"""Atualiza a branch 'gh-pages' com um redirecionador fixo para o link atual do Cloudflare Tunnel.

Nao altera a branch atual nem o working tree do repositorio.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def _run_git(args: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def get_origin_and_pages_url() -> tuple[str, str]:
    origin = os.environ.get("GITHUB_PAGES_REPO", "").strip()
    if not origin:
        res = _run_git(["remote", "get-url", "origin"], REPO_ROOT)
        if res.returncode != 0 or not res.stdout.strip():
            raise RuntimeError("Nao foi possivel obter a URL do remote 'origin'.")
        origin = res.stdout.strip()

    # Suporta HTTPS (https://github.com/user/repo.git) e SSH (git@github.com:user/repo.git)
    match = re.search(r"github\.com[:/]([^/]+)/([^/]+?)(?:\.git)?$", origin, re.IGNORECASE)
    if not match:
        raise RuntimeError(f"Repositorio nao parece ser um repositorio GitHub: {origin}")

    owner, repo = match.group(1), match.group(2)
    if repo.lower() == f"{owner.lower()}.github.io":
        pages_url = f"https://{owner.lower()}.github.io/"
    else:
        pages_url = f"https://{owner.lower()}.github.io/{repo}/"
    return origin, pages_url


def build_index_html(target_url: str, updated_at: str) -> str:
    safe_url = target_url.replace('"', "&quot;")
    if target_url:
        fallback_block = f"""
      <p id="status" class="status">Conectando à mesa MANGUE...</p>
      <a id="open-btn" class="btn" href="{safe_url}">ENTRAR AGORA</a>
      <p class="hint">Se não redirecionar automaticamente, toque no botão acima.</p>"""
    else:
        fallback_block = """
      <p id="status" class="status">Aguardando o servidor iniciar...</p>
      <a id="open-btn" class="btn hidden" href="#">ENTRAR AGORA</a>
      <p class="hint">Assim que o host abrir o túnel, recarregue esta página.</p>"""

    return f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
  <meta http-equiv="Pragma" content="no-cache" />
  <meta http-equiv="Expires" content="0" />
  <title>MANGUE // Game Store</title>
  <style>
    :root {{
      --bg: #060914;
      --cyan: #00f0ff;
      --magenta: #ff2e93;
      --text: #e6f1ff;
      --muted: #8b9bb4;
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at top, #101936 0%, var(--bg) 65%);
      color: var(--text);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 24px;
      text-align: center;
    }}
    .card {{
      width: 100%;
      max-width: 420px;
      background: rgba(12, 18, 38, 0.85);
      border: 1px solid rgba(0, 240, 255, 0.35);
      border-radius: 16px;
      padding: 32px 24px;
      box-shadow: 0 0 30px rgba(0, 240, 255, 0.12);
    }}
    h1 {{
      font-size: 1.8rem;
      letter-spacing: 0.18em;
      color: var(--cyan);
      margin-bottom: 8px;
    }}
    .sub {{
      font-size: 0.85rem;
      letter-spacing: 0.2em;
      color: var(--magenta);
      margin-bottom: 24px;
    }}
    .status {{
      font-size: 1rem;
      margin-bottom: 20px;
      color: var(--text);
    }}
    .btn {{
      display: inline-block;
      padding: 14px 28px;
      border-radius: 10px;
      background: var(--cyan);
      color: #050814;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-decoration: none;
      transition: transform 0.15s ease, opacity 0.15s ease;
    }}
    .btn:active {{ transform: scale(0.97); }}
    .hidden {{ display: none; }}
    .hint {{
      margin-top: 16px;
      font-size: 0.8rem;
      color: var(--muted);
    }}
    .ts {{
      margin-top: 12px;
      font-size: 0.72rem;
      color: rgba(139, 155, 180, 0.65);
    }}
  </style>
</head>
<body>
  <main class="card">
    <h1>MANGUE</h1>
    <div class="sub">GAME STORE</div>{fallback_block}
    <p id="updated" class="ts">Atualizado: {updated_at}</p>
  </main>
  <script>
    (async function () {{
      const fallbackUrl = {json.dumps(target_url)};
      const suffix = window.location.search + window.location.hash;
      const statusEl = document.getElementById("status");
      const btnEl = document.getElementById("open-btn");

      function go(url) {{
        if (!url) return false;
        const finalUrl = url.replace(/\\/+$/, "") + suffix;
        btnEl.href = finalUrl;
        btnEl.classList.remove("hidden");
        statusEl.textContent = "Redirecionando para a mesa...";
        window.location.replace(finalUrl);
        return true;
      }}

      try {{
        const resp = await fetch("./url.json?t=" + Date.now(), {{ cache: "no-store" }});
        if (resp.ok) {{
          const data = await resp.json();
          if (data && data.url && go(data.url)) return;
        }}
      }} catch (_) {{}}

      go(fallbackUrl);
    }})();
  </script>
</body>
</html>
"""


def publish_gh_pages(target_url: str) -> str:
    origin, pages_url = get_origin_and_pages_url()
    updated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    user_name = _run_git(["config", "--get", "user.name"], REPO_ROOT).stdout.strip() or "MANGUE Bot"
    user_email = (
        _run_git(["config", "--get", "user.email"], REPO_ROOT).stdout.strip()
        or "mangue@users.noreply.github.com"
    )

    with tempfile.TemporaryDirectory(prefix="mangue-gh-pages-") as tmp:
        tmp_path = Path(tmp)
        (tmp_path / ".nojekyll").write_text("", encoding="utf-8")
        (tmp_path / "url.json").write_text(
            json.dumps({"url": target_url, "updated_at": updated_at}, indent=2) + "\n",
            encoding="utf-8",
        )
        (tmp_path / "index.html").write_text(
            build_index_html(target_url, updated_at),
            encoding="utf-8",
        )

        cmds = [
            ["init", "-b", "gh-pages"],
            ["config", "user.name", user_name],
            ["config", "user.email", user_email],
            ["add", ".nojekyll", "url.json", "index.html"],
            ["commit", "-m", f"Update MANGUE tunnel URL ({updated_at})"],
            ["push", "--force", origin, "gh-pages:gh-pages"],
        ]
        for cmd in cmds:
            res = _run_git(cmd, tmp_path)
            if res.returncode != 0 and cmd[0] == "push" and "schannel" in (res.stderr or "").lower():
                res = _run_git(["-c", "http.sslBackend=openssl", *cmd], tmp_path)
            if res.returncode != 0:
                err = (res.stderr or res.stdout).strip()
                raise RuntimeError(f"Falha em 'git {' '.join(cmd)}': {err}")

    return pages_url


def main() -> None:
    if len(sys.argv) < 2:
        print("Uso: python scripts/update_gh_pages.py <URL | --init>")
        sys.exit(1)

    arg = sys.argv[1].strip()
    target_url = "" if arg == "--init" else arg.rstrip("/")

    try:
        pages_url = publish_gh_pages(target_url)
    except Exception as exc:
        print(f"[AVISO] Nao foi possivel atualizar o GitHub Pages: {exc}", file=sys.stderr)
        sys.exit(1)

    print(f"GITHUB_PAGES_URL={pages_url}")


if __name__ == "__main__":
    main()
