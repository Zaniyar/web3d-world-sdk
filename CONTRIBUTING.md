# Contributing

Bug reports, questions and pull requests are welcome. For larger changes, please open an issue first, so that nobody works in vain.

- **Compatibility comes first.** Worlds load `/sdk/v1/` directly from web3d.world. A change must not break a world that runs today. New options are fine, renamed or removed ones are not. `test/frozen/v1` is a world from the first day; never edit it, every later SDK has to run it unchanged.
- **The SDK has no dependencies and no build step.** It must keep doing nothing when a world runs on its own address.
- **Names of strangers are always text, never HTML.**
- **Tests:** run `npm test` and `npm run test:browser`. Add a test when you fix a bug or add a feature.
- **Only add what you may pass on.** Name the source and licence of third-party code or assets in `NOTICE`. Do not add models or code from other people's worlds without their permission.
- **Never add keys, passwords or personal data.**

By submitting a contribution you license it under the Apache License 2.0 (section 5 of the licence). You keep your copyright.

## Security

Please do not report security problems in a public issue. Write to hello@web3d.world and describe how to reproduce the problem.
