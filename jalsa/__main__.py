import argparse
import os
from getpass import getpass

from .store import engine, initialize, migrate

parser = argparse.ArgumentParser()
parser.add_argument("command", choices=("migrate", "initialize"))
args = parser.parse_args()
db = engine(os.environ["JALSA_DATABASE_URL"])
if args.command == "migrate":
    migrate(db)
else:
    email = input("First administrator Google email: ").strip()
    pin = getpass("Initial six-digit synchronization PIN: ")
    if pin != getpass("Repeat PIN: "):
        raise SystemExit("Mismatch")
    from .accounts import provision

    event = initialize(db, email, pin)
    with db.begin() as c:
        token = provision(c, event, email.lower())
    print("Save privately. Single-use Jalsa setup code:", token)
