# Midi Kitty

Midi Kitty is a browser music studio with a 25-key keyboard, three synthesized cat voices, a microphone sampler, eight beat pads, and a one-bar looper. Play with a mouse, touch, a computer keyboard, or a MIDI controller. Web Audio generates the sound locally. Your draft and saved loops live in the browser.

## Run locally

Use Node.js 22 or newer. From the project directory, run

```sh
npm ci
npm run dev
```

Open [Midi Kitty on localhost](http://localhost:5173). Desktop Chrome is a good choice for MIDI. You can play the built-in sounds without a microphone or controller.

**Try a first loop.** Click **Load demo beat** to start the drums. Choose a voice, press **Rec** during playback, and play a melody with the letter keys. Press **Rec** again to finish overdubbing, then **Save loop** to keep a named copy.

## Play keys and pads

### Meow Keys

Choose **Classic Meow**, **Baby Mew**, **Sleepy Purr**, or **Sampler**. The on-screen keys span two octaves, from C4 to C6 by default. Use **−** and **+** on either side of the music note in the Meow Keys header to shift the keyboard.

| Input | What it plays |
| --- | --- |
| A W S E D F T G Y H U J K | One chromatic octave, from the leftmost C through the center C |
| 1–8 | Beat pads by number |
| Mouse or touch | Any on-screen key or pad |
| MIDI | Notes and pads with velocity and pressure when supported by the controller |

With each note, the mascot tilts to the opposite side and stars fly outward and back along randomized paths. The mascot and stars grow from their resting size at velocity 1 to double size at 100. The three stars gain a companion at velocity 51 and another every ten steps, reaching eleven stars at 121–127. Live notes and loop playback use the same animation. Enable reduced motion on your device to turn it off.

### Beat Pads

The kit dropdown changes all eight sounds, including the sounds used by the current drum pattern. The layout matches the MPK mini 3, with pads 5–8 across the top and 1–4 across the bottom.

| Kit | Top row · 5–8 | Bottom row · 1–4 |
| --- | --- | --- |
| Classic | Open Hat, Tom, Pop, Bell | Kick, Snare, Hi-hat, Clap |
| Silly Kitty | Squeak, Boing, Kiss, Sparkle | Air Horn, Snap, Bubble, Clang |
| Pixel Pop | Open Hat, Tom, Pop, Bell | Kick, Snare, Hi-hat, Clap |
| Sampler | Your recordings on pads 5–8 | Your recordings on pads 1–4 |

**Pixel Pop** gives the drum sounds short, arcade-style hits and stepped pitch changes. Pad numbers and MIDI assignments stay in place when you switch kits.

### Record a different sound for each pad

1. Choose **Sampler** in Beat Pads. This stops the looper and opens the same recorder used by Meow Keys.
2. Select a pad by number. Click **Record** and make a sound for up to five seconds. Click **Stop** to finish early.
3. Trim the waveform, adjust **Level**, and try **Reverse**, **Jumble**, or **Echo**. Click **Preview** to audition that pad.
4. Select another pad and repeat. A music note marks each recorded slot. **Use pads** applies the whole set. Closing the dialog without applying discards the session's changes.

Use **Edit pad samples** to change a slot later. **Clear pad** returns that pad to its Classic sound. **Reset to full recording** keeps the recording and resets its edits. Empty slots play Classic sounds. Changing kits keeps your recordings available. Each pad plays its own sound once per hit, including when triggered by MIDI, number keys, or the sequencer.

### Sound Controls

Adjust **Volume**, **Tone**, **Drum decay**, **Attack**, **Release**, **Drum mix**, **Vibrato**, and **Echo**. The two stick controls change pitch bend and modulation. The Sampler also has its own level and effects.

## Record and edit a Meow Keys sample

1. Choose **Sampler** in Meow Keys. Opening the sampler stops the looper.
2. Click **Record** and allow microphone access. Click **Stop** or wait five seconds.
3. **Preview** the take. The editor suggests a selection that skips quiet edges. Drag either edge of the waveform or use **Start** and **End** for fine adjustments. **Level** ranges from 0% to 150%.
4. Try the effects below, then click **Use sample**. Closing the dialog without applying discards the changes.

| Effect | What you hear |
| --- | --- |
| Jumble | Four equal sections of the selection in a random order. **Shuffle again** picks another order. |
| Reverse | The selection played backwards, including the shuffled sequence if Jumble is on. |
| Echo | Three progressively quieter repeats of the result. |

Hold the marked center C to hear the sample at its original speed. At **OCT 4**, that key is C5. One octave down plays at half speed and lasts twice as long. One octave up plays at double speed. The original pitch stays on the same note when you shift octaves.

**Edit sample** reopens the full take. **Reset to full recording** restores the quiet edges, sets the level to 100%, and clears the effects. All Sampler notes on Meow Keys share one recording, independent of the eight pad slots. Save a named copy before using **Record again** if you want to keep the previous sound.

## Shape a sample with ADSR

Open **Edit sample** for Meow Keys or **Edit pad samples** for Beat Pads. Select a recorded pad if needed, then expand **ADSR envelope** beneath **Level**. Each recording has its own volume curve. The graph updates as you move the sliders.

| Control | What it changes |
| --- | --- |
| Attack | Time to rise from silence to the peak |
| Decay | Time to fall from the peak to the sustain level |
| Sustain | Level held after decay, from 0% to 100% of the peak |
| Release | Time to fade to silence when you lift a key or a one-shot reaches its end |

Attack, decay, and release each range from 0 to 2,000 ms. Try 20 ms attack, 150 ms decay, 40% sustain, and 200 ms release. At 100% sustain there is no drop during decay. For short sounds, the app scales the stages to fit the available audio. Sustain does not loop or extend the recording.

**Preview** plays the whole selection with its fade-out. Use **Use sample** or **Use pads** to apply the settings. A custom key envelope overrides the global Attack and Release controls for that sample. **Reset envelope** removes just the envelope and restores normal playback. **Reset to full recording** also clears the envelope along with the trim, level changes, and effects.

## Build a loop

The Beat Looper has 16 steps, grouped into four beats. Set the tempo from 50 to 220 BPM. Recorded notes and pad hits snap to the grid.

| Action | Result |
| --- | --- |
| **Rec** while stopped | Four clicks at the chosen tempo and a visible countdown. Recording begins on step 1. Press **Rec** or **Stop** during the count-in to cancel. |
| **Rec** during playback | Start or stop overdubbing immediately. The loop keeps playing. |
| **Play** or **Stop** | Start the loop from step 1 or stop playback and recording. |
| Tap a drum step | Toggle that hit. |
| Tap a filled Meow Keys step | Remove all notes starting on that step. |
| **Clear** | Erase the current drum pattern and melody. Saved library entries remain intact. |
| **Load demo beat** | Replace the drum pattern and start playback. The melody stays in place. |

Each recorded key note remembers its voice, velocity, duration, and pressure. You can layer different voices by switching between passes. The pad kit applies to the entire pattern.

## Save and reopen your work

Click **Save loop**, enter a name, and click **Save**. Reuse a name to confirm replacement or choose another name to keep both versions. **Library** lists loops newest first with a pattern preview, tempo, and save date. Choose **Open** and then **Play** to listen. **Delete** removes a named entry after confirmation.

A saved loop includes the drums, melody, tempo, octave, selected voice, pad kit, and sound controls. Entries marked **Sample** embed the full key and pad recordings as Base64 audio. Each recording retains its trim, level, ADSR envelope, effects, and exact shuffle order. The key sample also retains its root note. Recording a new sound in the draft leaves previously saved copies intact. Opening a loop keeps your current MIDI configuration.

Both autosave and **Save loop** store attack, decay, and release in milliseconds and sustain as a percentage for each recording. They also remember whether its envelope is active. **Reset envelope** saves the inactive state, so reopening the loop leaves global key controls in effect. A custom envelope with zero values stays active.

### Where data lives

Midi Kitty uses `localStorage` in the current browser profile. The site address matters, including the protocol, hostname, and port. For example, localhost and a deployed site have separate libraries.

| Storage key | Contents |
| --- | --- |
| `midikitty-v1` | Autosaved working draft and MIDI settings |
| `midikitty-loop-v1:<name>` | Independent named loop and its recording, if present |

Save the draft under a name before opening another loop if you want to keep both. The library does not sync between devices. Clearing site data removes drafts and saved recordings. Sample recordings use more storage than note patterns. If a save fails, check browser storage permissions and available space.

## Connect MIDI

Use a browser with Web MIDI support on localhost or trusted HTTPS. Connect the controller, click **Connect MIDI**, and allow access. Open the gear menu to select an input or listen to all connected inputs. If the app is waiting for input, check the selected device and USB connection.

### Akai MPK mini 3

Start with the MPC program by holding **Prog Select** and tapping **Pad 1**.

| Hardware | Default mapping |
| --- | --- |
| 25 keys | At the hardware's default octave, the keys match the on-screen OCT setting. Hardware octave shifts apply on top. |
| Pads in banks A and B | Channel 10 notes 36–51, CC 16–31, or program changes 0–15. Both banks address the same eight sounds. |
| Knobs 1–8 | Absolute CC 70–77 control the first eight Sound Controls in display order. |
| Thumbstick | Pitch bend and CC 1 modulation. |

Other MIDI keyboards use their incoming note pitches. When a controller sends aftertouch, pressure can change held notes and accent pad tails in note mode.

### MIDI Learn

Choose the pad channel in MIDI settings or select **MIDI Learn only** to disable the default pad mapping. Turn on **MIDI Learn**, select a pad or click **Assign MIDI** beneath a sound control, then tap or move the hardware control. Learned mappings take precedence for matching messages. Use **Reset learned mappings** in settings to remove custom assignments.

## Development and deployment

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve `public/` and refresh open tabs on file changes. Refresh stops playback and requires reconnecting MIDI. |
| `node --test` | Run the sampler, library, and mascot tests with simulated browser and audio inputs. |
| `npm run build` | Rebuild `dist/` from `public/`. |
| `npm run preview` | Serve the last build without automatic refresh. |

Both servers default to `localhost:5173`. Set `HOST` or `PORT` to change the listening address. To preview on a trusted local network, run

```sh
npm run build
HOST=0.0.0.0 npm run preview
```

Open `http://<computer-LAN-IP>:5173` on another device. The screen keyboard and looper work over HTTP. For microphone capture and Web MIDI, use localhost on the device with the hardware or serve the app over trusted HTTPS.

For Vercel, import the repository or run `npx vercel` from this directory. The included `vercel.json` uses `npm run build` and publishes `dist/`. Use `npx vercel --prod` when ready to publish to production.

### Source map

- `public/app.js` coordinates the interface, performance input, sequencer, draft, and loop restore.
- `public/audio.js` synthesizes the voices and pads and renders sample edits.
- `public/mascot.js` animates the mascot and stars on each note.
- `public/sampler.js`, `public/library.js`, and `public/midi.js` handle recording and editing, named saves, and controller input.
- `public/index.html` and `public/style.css` define the layout and appearance.
- `scripts/` contains the development server and build script. See [AGENTS.md](AGENTS.md) for project change and verification guidelines.
