# Phone calls and drone apps: what is real, what is simulated, which keys are needed

Read in December 2026. Nothing here has been connected to a real phone line or a real drone.

## What works now
| Part | State |
|---|---|
| Call AI (keywords, then our trained classifier) | Real. It runs inside the browser page of whoever opens the app. No server, no key, no cost. A 0.4 MB file. |
| Practice phone call and its summary | The call is made up. The summary is really worked out in the page from the words. |
| Adding a drone and recommending a drone and module | Real rules, on makers' published figures that a person confirms. Our mount weight is an estimate. |
| Looking a drone up | A short list we read ourselves works now. The AI web search (`api/drone-lookup.js`) is written and tested with made-up replies. It needs a key and has never run for real. |
| Arm, Send and Release buttons | Simulated. They show the request each maker's system would get and send nothing. |

## A real phone number
A web page cannot answer a phone call. The path is: caller, phone company, our server, officer app.

1. Someone calls a number we rent.
2. The phone company turns speech into text and posts each piece to our server ([Twilio's real-time transcription](https://www.twilio.com/docs/voice/twiml/transcription) does this).
3. The server checks that the message really came from the phone company and passes the words to the officer app.
4. The page reads the words with the same AI as now and shows the summary. The officer decides.

Steps 1 to 3 are not built. They need:

| Needed | Where it goes | Cost we found |
|---|---|---|
| Twilio Account SID and Auth Token | Server settings only, never in the page or in git | Phone number $1.15 a month, calls $0.0085 a minute, real-time text $0.027 a minute ([price page](https://www.twilio.com/en-us/voice/pricing/us)) |
| One US phone number | Rented in the Twilio account | above |
| A small database | So the server can hand a call to the right officer | Not chosen |
| `ANTHROPIC_API_KEY` (optional) | Server settings only | Only for the second opinion and the drone search. Set a spending limit first |

Before a number goes live: its greeting must say it is a school demo and that a real emergency means 911. Callers must also be told they are being recorded or transcribed, and agree. Rules differ by state, so ask an adult who knows them. A real agency would connect its own dispatch system, not a number like this.

## Which makers let another app fly the drone
| System | What the maker publishes | What we could do |
|---|---|---|
| MAVLink (ArduPilot, PX4) | Open standard. Arming is [MAV_CMD_COMPONENT_ARM_DISARM](https://ardupilot.org/dev/docs/mavlink-arming-and-disarming.html). [ArduPilot Copter](https://ardupilot.org/copter/docs/common-mavlink-mission-command-messages-mav_cmd.html) also has a gripper command | The best first real test, in ArduPilot's simulator, with no drone and no key |
| DJI Cloud API | [Takeoff and fly-to commands](https://developer.dji.com/doc/cloud-api-tutorial/en/feature-set/dock-feature-set/drc.html) for drones in a DJI dock. A search result for DJI's [support table](https://developer.dji.com/doc/cloud-api-tutorial/en/overview/product-support.html) said the Dock 3 and Matrice 4TD do not support other companies' payloads there. We could not open the table to confirm it | Needs a DJI developer account, a DJI dock and an agency server |
| Skydio Cloud API | [Skydio](https://www.skydio.com/developer-tools) says other apps can plan missions and start flights. Real-time MAVLink control is for the X10D only. The page says nothing about releasing a payload | Needs an agency's Skydio account and token |
| Parrot Olympe | [A toolkit](https://developer.parrot.com/docs/olympe/index.html) for a computer beside the pilot. It lists the ANAFI USA | Needs the drone. It cannot run in a browser |
| BRINC LiveOps | [An open API for partners](https://brincdrones.com/integrations/). We found nothing that says it lets another app fly the drone | Ask BRINC |
| Anything else | The pilot uses the maker's own app | Works today. The officer app keeps the record |

**Release does not depend on the maker.** Our module opens its own latch with its own battery. The radio link that would carry the officer's Release press to it in the air is not designed yet.

## Rules that stay, whatever the link
- The three buttons appear only after a named person has approved that launch, and they work only in order.
- Release asks the person to confirm that the drop spot is clear.
- A Lite module has no latch or battery, so it cannot drop anything. Its last button records that the drone landed, its propellers stopped and a person opened the strap.
- The module refuses once its time window has passed. It closes by itself even if every link is lost.
- Every press goes in the approval log with the person's ID.
- A real link must keep the drone's own safety checks on. We never send a forced arm command.

## Limits to know
- The three buttons are in the demo only. With the signing relay connected they do not appear, because the relay does not carry flight commands.
- An added drone needs its own saddle for our mount. We have designed two: Skydio X10 and DJI Matrice 4TD.
- Added drones are kept in one browser.
