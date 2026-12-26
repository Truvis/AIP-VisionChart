# Third-party notices

VisionChart bundles two third-party components and one table of names. All are inlined into
`dist/visionchart.html`, and the built file carries their notices with it: the js-yaml MIT notice sits at
the top of the vendored script, the IBM Plex copyright notice and full licence sit in an HTML comment
just before the embedded fonts, and the MITRE notice sits above the table and in Help → About.

## js-yaml 4.3.3

- **What.** YAML parser, used only by homelab YAML import (`src/js/hl_yaml.js`).
- **Where.** `src/js/vendor/js-yaml-4.3.3.js`. The code is the published `dist/js-yaml.min.js`
  from the npm tarball `js-yaml-4.3.3.tgz`, unchanged, wrapped in a private function scope so
  that only `jsyaml` is visible to the app. The tarball's sha512 is recorded in the file header.
- **Source.** https://github.com/nodeca/js-yaml
- **Licence.** MIT, Copyright (C) 2011-2015 by Vitaly Puzrin. Full text:
  [licenses/js-yaml-LICENSE](licenses/js-yaml-LICENSE).

## IBM Plex fonts

- **What.** IBM Plex Sans (Regular, Medium, SemiBold), IBM Plex Sans Condensed (Medium,
  SemiBold) and IBM Plex Mono (Regular, Medium), used for the interface, diagram text and
  exports.
- **Where.** `src/css/fonts.css`, as WOFF2 files in `data:` URIs. These are subsets that keep the
  230 characters the app uses. The name tables record font versions 3.2 (Sans), 1.3 (Sans
  Condensed) and 2.3 (Mono), and copyright IBM Corp. (2018, 2019 and 2017 respectively).
- **Source.** https://github.com/IBM/plex
- **Licence.** SIL Open Font License 1.1, Copyright © 2017 IBM Corp., with Reserved Font Name
  "Plex". Full text: [licenses/IBM-Plex-OFL.txt](licenses/IBM-Plex-OFL.txt). It is copied from
  the `@ibm/plex-sans`, `@ibm/plex-sans-condensed` and `@ibm/plex-mono` npm packages, whose
  licence files are identical.

The subsets are smaller than IBM's own files, so under the licence's definitions they are
"Modified Versions". Clause 3 of the OFL says a Modified Version may not use the Reserved Font
Name without written permission from the copyright holder, and these subsets still carry the
"IBM Plex" names. Before publishing, either confirm this use is acceptable, or replace the
subsets with IBM's unmodified WOFF2 files (the packages include per-script split files), or
rename the fonts.

## MITRE ATT&CK technique names

- **What.** The numbers and names of the techniques and sub-techniques of the three matrices of ATT&CK v20.2 (Enterprise 227 and 479,
  ICS 78 and 26, Mobile 78 and 47), shown in the ATT&CK list and in reports. No descriptions and no other content.
- **Where.** `src/js/zr_attack.js`, which says how to renew the table.
- **Source.** https://attack.mitre.org/techniques/enterprise/, https://attack.mitre.org/techniques/ics/ and
  https://attack.mitre.org/techniques/mobile/
- **Terms.** https://attack.mitre.org/resources/legal-and-branding/terms-of-use/. © 2026 The MITRE Corporation. This work is
  reproduced and distributed with the permission of The MITRE Corporation.

  > The MITRE Corporation (MITRE) hereby grants you a non-exclusive, royalty-free license to use ATT&CK® for research,
  > development, and commercial purposes. Any copy you make for such purposes is authorized provided that you reproduce
  > MITRE's copyright designation and this license in any such copy.

## Development tools (not bundled, not committed)

The checks in `tools/` install acorn 8.19.0 and acorn-walk 8.3.5 (both MIT) and Playwright 1.65.0
(Apache-2.0) from npm, pinned in `tools/package-lock.json`. They run only during development and
CI, are not part of the built app, and their `node_modules/` folder is not committed.

## Other references (no code included)

The homelab YAML import reads the `inventory.yaml` format of Goblinmine's homelab-diagram
(https://github.com/Goblinmine/homelab-diagram, MIT), and the visual report follows that
project's visual conventions. No code or artwork from it is included.

VisionChart's icons and shapes are drawn in code by its own glyph helpers (`src/js/c_lib.js`);
no third-party icon set is bundled. Vendor icon packs a user imports stay in that user's browser
and are not part of this repository.
