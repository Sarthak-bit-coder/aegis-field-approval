# Aegis Field Approval

The officer's website for Aegis, a student design for a drone dock that loads the right emergency module. An officer reads the call, sees which module and drone fit, scans the module's tag and approves or rejects the launch.

**This is a demo.** The calls, people and stock are made up, the dock is simulated, sign-in has no passwords, and nothing here has flown. In an emergency, call 911.

## Run it
```
npm install
npm run build
npm run preview
npm test
```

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
