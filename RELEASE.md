> v0.4.9 ~ "Menu items only light up for their own routes"

---
## Fixed

- **A menu item is active only on its own route and the routes under it.** The sidebar, the sidebar navigator and the header menu matched route names by their first characters, so a sibling route whose name began the same way lit up both items. In Ledger, opening Settings, then Accounting sync, also highlighted Accounting Settings. Routes are now matched a whole segment at a time.

---
## Upgrading

- Nothing to change.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
