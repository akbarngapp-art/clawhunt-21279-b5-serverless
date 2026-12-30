# Reference solution

Drop-in replacements for the three stub files in the starter workspace.
The store, catalog, and tests are unchanged.

Apply and verify from the package root:

```sh
cp -r workspace /tmp/solved
cp solution/src/*.mjs /tmp/solved/src/
node verifier/verify.mjs /tmp/solved   # expect: all checks pass, exit 0
node verifier/verify.mjs workspace     # starter: webhook checks fail, exit 1
```

Design notes: signature is checked over the raw (base64-decoded) body
before any parsing or state access; idempotency is keyed on the client key
plus a SHA-256 of the raw body, so a retry returns the stored outcome
without touching stock while key reuse with a different body conflicts;
stock is validated for every merged line before any decrement, making
reservation atomic within the injected store; all money math is integer
cents. State lives only in the injected store, so a fresh store is a fresh
function instance.
