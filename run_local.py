"""Serves the web app from this computer so you can try it before it is hosted anywhere.

  python3 run_local.py            -> only this Mac:  http://localhost:8765
  python3 run_local.py --phone    -> also phones on the same Wi-Fi (prints the address to open)

Add ?demo to the address to try it with made-up data and no account.
Stop it with Ctrl+C.
"""
import argparse
import functools
import socket
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parent / "web"


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Always hand out the newest files while developing.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def lan_address() -> str:
    """This Mac's address on the local network (no data is sent by this lookup)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--phone", action="store_true", help="also reachable from other devices on the same Wi-Fi")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    host = "0.0.0.0" if args.phone else "127.0.0.1"
    server = ThreadingHTTPServer((host, args.port), functools.partial(Handler, directory=str(WEB)))
    print(f"On this Mac:   http://localhost:{args.port}")
    if args.phone:
        print(f"On your phone: http://{lan_address()}:{args.port}   (same Wi-Fi)")
    print("Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
