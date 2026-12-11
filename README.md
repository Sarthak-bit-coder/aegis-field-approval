# Aegis Field Approval

The officer's website for Aegis, a student design for a drone dock that loads the right emergency module. An officer reads the call, sees which module and drone fit, scans the module's tag and approves or rejects the launch.

**This is a demo.** The calls, people and stock are made up, the dock is simulated, and nothing here has flown. In an emergency, call 911.

## Run it
```
npm install
npm run demo
npm test
```

That is the demo: made-up accounts and no sign-in, for your own computer.

## The private website
The hosted copy is for invited police officers and first responders. `gate.js` runs on the server before every page, file and API call, and sends anyone who is not signed in to the sign-in page. The code in this repo is public; the hosted website is not.
- **Getting in.** An admin checks with the agency, then makes an invitation link on the People page. It works once, for 72 hours, and the person picks their own password.
- **Passwords** are stored only as salted scrypt hashes, in a private store. Eight wrong tries lock an account for 15 minutes.
- **Sessions** last 12 hours in a signed cookie that page scripts cannot read, over HTTPS. Blocking a person ends their session within a minute.
- **Not done yet:** a second sign-in step such as a security key, and an agency's own login. A real agency would need both.

To host it: a Vercel project with a private Blob store and a `SESSION_SECRET` of 32 random bytes, then `admin-link.mjs` in `Module/Police app software/server` makes the first admin's link.

## How a launch is decided
1. Keyword rules read the call. If the words are not clear, a person chooses.
2. Fixed rules check each module's date, charge, seat and weight against each drone, and recommend a pair.
3. A named person scans the tag and approves. Nothing moves without a signed approval.

A small AI trained on made-up calls gives a second reading after the keyword rules. It runs in the page, so call text stays on the device. It can suggest, never choose or approve.

## How it connects
- A link opens one call: `/?call=INC-4101`. The link holds only the call's ID.
- The approval log, signatures and dock run through the relay in [aegis-explorer](https://github.com/Sarthak-bit-coder/aegis-explorer), folder `firmware/relay`.
- Module designs come live from [aegis-modules](https://github.com/Sarthak-bit-coder/aegis-modules).
- The call AI comes from [aegis-explorer](https://github.com/Sarthak-bit-coder/aegis-explorer), folder `ai/call-parser`, where its training data and scores are.

## Where to change it
The app is kept in [aegis-explorer](https://github.com/Sarthak-bit-coder/aegis-explorer), under `Module/Police app software`, and copied here with `export-site.mjs`. Please open pull requests there.

## Licence
Code is MIT. Street shapes in `demo-map.json` are from OpenStreetMap contributors under the ODbL.
