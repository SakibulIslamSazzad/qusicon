# Qusicon

Personal Spotify listening observatory, hosted at https://sakibulislamsazzad.github.io/qusicon/.

## Publish
In repository Settings → Pages, choose Deploy from a branch, main, / (root), then Save.

## Spotify setup
Client ID: `044ab4c46099410592766ae722613b2d` (a public identifier, not a secret).
Register this exact Redirect URI in your Spotify Developer Dashboard:
`https://sakibulislamsazzad.github.io/qusicon/`

Open the published site and click Connect Spotify. Approve read-only access to currently playing music, recently played tracks and top tracks. Browser authorization uses Authorization Code with PKCE and validates state. No Client Secret is needed or should ever be committed.

Tokens stay in sessionStorage for the browser tab's session and are cleared by Disconnect. The site calls Spotify directly; no listening history or credentials are published to GitHub. In development mode, eligible users may need access in your Spotify developer app settings. Account and access-tier requirements are controlled by Spotify.

The page checks playback every 5 seconds while visible, handles token refresh and rate-limit retry delays, and pauses polling when hidden. It cannot track while the page is closed or share your current song publicly with visitors. A private backend would be needed for a public now-playing feed.

Album artwork remains unaltered and links back to Spotify. The red matrix is decorative. The full-page rainbow dot matrix uses ambient motion by default and becomes more active during Spotify playback. Optional Use microphone mode analyzes nearby sound locally with Web Audio to drive rainbow frequency bands; no microphone recording is uploaded. Microphone input is started only by clicking the button and approving browser permission, and stops through Stop microphone, Disconnect or page exit. Motion reduction honors operating-system preferences and the on-page toggle. Preview effects does not play music.

## Validation
JavaScript syntax and mocked OAuth/playback scenarios can be checked independently. Live OAuth requires the deployed HTTPS callback and user consent.
