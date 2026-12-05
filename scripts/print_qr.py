import sys
from pathlib import Path
import qrcode


def main() -> None:
    if len(sys.argv) < 2:
        print("Uso: python scripts/print_qr.py <URL>")
        sys.exit(1)

    url = sys.argv[1].strip()
    qr = qrcode.QRCode(border=2)
    qr.add_data(url)
    qr.make(fit=True)

    print("\n=============================================")
    print(f"  LINK PUBLICO: {url}")
    print("=============================================\n")
    qr.print_ascii(invert=True)

    out_dir = Path(__file__).resolve().parent.parent
    (out_dir / ".public_url").write_text(url, encoding="utf-8")

    out_path = out_dir / "qr_code.png"
    img = qr.make_image(fill_color="#00f0ff", back_color="#050814")
    img.save(out_path)
    print(f"\nQR Code salvo tambem em: {out_path}\n")


if __name__ == "__main__":
    main()
