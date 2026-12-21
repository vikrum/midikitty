# Working on Midi Kitty

## Follow a change through the whole app

Treat the user's request as a change to a complete workflow. Before editing, trace where the affected data enters the app, how it changes, where it is stored, and how it is used again. Apply the change consistently to every relevant path. Keep unrelated behavior intact.

**When in doubt, ask the user.** If more than one interpretation would materially change what someone hears, what gets saved, or what happens to existing work, ask a concise question before committing to that choice. Explain the practical difference. Check the code and README first for decisions the project already makes.

For each change, consider which of these paths are affected.

- **Input and display.** Check mouse, touch, computer keyboard, MIDI, and MIDI Learn. Keep labels, shortcuts, accessible names, pad positions, highlights, and sequencer rows consistent.
- **Sound and timing.** Compare preview, live playing, recording, and loop playback. Check count-in, overdubbing, note release, stopping, and cancelling where relevant.
- **State and storage.** Decide what belongs to an individual note, the whole loop, or the device. Check defaults, the working draft, named saves, overwrite, page reload, library restore, and reset. Restore both the audible state and the visible controls. Consider existing saves and storage failures.
- **Documentation and tests.** Update the README for changed behavior and add regression coverage for the complete workflow. Include cancellation and missing optional data when relevant.

### Example — saving a sampler loop

A loop should sound the same when reopened after the user records something else. Follow the sample from capture and editing through `snapshot()` in `public/app.js`, the draft and library writes, restore, decoding, and playback. The saved loop needs its own encoded recording, root note, trim, level, effects, and exact Jumble order. Keep the recording even if the selected voice has changed. Opening a loop without a sample should clear the previous sample. MIDI mappings belong to the device setup and should survive opening either loop.

Verify by saving loop A, changing the sample and saving loop B, then reopening each after a reload. Check that edits to B leave A intact and that a loop without a sample still plays correctly.

## Project conventions and verification

- Edit source files in `public/`. The build regenerates `dist/`. Development and build scripts live in `scripts/`, and tests live in `tests/`.
- Run `node --test` and `npm run build` for app changes. Use `npm run dev` for interactive checks and `npm run preview` to check the built site when relevant.
- Use disposable test data for save and restore checks. Preserve the user's recordings, library, and MIDI configuration.
- Report what was verified and distinguish automated simulations from listening tests, real microphone capture, and physical MIDI checks. State any remaining limitations.
