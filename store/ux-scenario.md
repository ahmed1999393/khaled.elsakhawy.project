# AR TV Player — Smart TV UX Scenario (LG webOS & Samsung Tizen)

- **Application Name:** `AR TV Player`
- **LG App ID:** `com.artv.streamplayer`
- **Samsung App ID:** `artvplayer.ARStreamPlayer`
- **Version:** `8.0.0`
- **Target Resolution:** `1920x1080`
- **Privacy Policy URL:** `[[PRIVACY_POLICY_URL]]`

## Preconditions
1. LG webOS or Samsung Tizen Smart TV connected to the internet.
2. `AR TV Player` v8.0.0 installed (TV build `dist-tv` packaged as `.ipk` or `.wgt`).
3. No channels, movies, series, or playlists are pre-loaded in the app.
4. Reviewer Test Code (generated in `admin-panel/index.php` and revoked after review): `[[TODO: REVIEWER_CODE]]`
5. Legal Test Xtream Codes or M3U Playlist (open-source / authorized test streams only): `[[TODO: LEGAL_TEST_PLAYLIST]]`

## Numbered Test Steps & Expected Results

1. **First Launch — Privacy & Data Consent (`PrivacyConsentModal`)**
   - **Action:** Launch `AR TV Player` from the TV Home Launcher.
   - **Expected Result:** Splash screen appears briefly, followed by `PrivacyConsentModal` displaying bilingual (Arabic & English) disclosure of what is sent (device identifier, subscription status, purchase data), `[[PRIVACY_POLICY_URL]]`, and two focusable buttons: **موافق — Accept** and **مش موافق — Decline**. No `syncDeviceWithPanel()` request fires before selection.

2. **4-Way D-Pad Navigation on `PrivacyConsentModal`**
   - **Action:** Press **Left**, **Right**, **Up**, and **Down** arrows on the remote between **Accept** and **Decline**.
   - **Expected Result:** Focus moves cleanly between both buttons with a visible high-contrast focus ring (`tv-remote-focused` / `focus:ring-4`), never traps or freezes, and requires no mouse. *(Runtime verification status: `not verified` in offline sandbox — run `npm run verify:focus` after `npm run build:tv`.)*

3. **Privacy Consent — Decline Path**
   - **Action:** Focus **مش موافق — Decline** and press **OK**.
   - **Expected Result:** App enters Local Player Mode without calling `syncDeviceWithPanel()` and opens `SourceSetup` (empty playlist list).

4. **Privacy Consent — Accept Path**
   - **Action:** Open **Settings** → **Accept Consent** (or clear app data and press **OK** on **موافق — Accept**).
   - **Expected Result:** Consent is stored locally; app calls `syncDeviceWithPanel()`, receives a per-device `X-Device-Token` and USD pricing config from `admin-panel/api.php`, and opens `SubscriptionScreen` (since no active subscription exists yet).

5. **4-Way D-Pad Navigation on `SubscriptionScreen`**
   - **Action:** Press **Up**, **Down**, **Left**, and **Right** across all plan buttons (Annual / Lifetime), the Activation / Reviewer Code input, **Activate Code**, and **Refresh Subscription Status**.
   - **Expected Result:** Every focusable control is reachable by 4-way D-Pad with a clear visible selection effect, >= 20px text at 1920x1080, zero WhatsApp/QR/`manage.php` links, and zero trial/free wording. Pressing **OK** on the code input opens the LG/Samsung Virtual Keyboard. *(Runtime verification status: `not verified` in offline sandbox — run `npm run verify:focus`.)*

6. **Subscription Payment Step — Success & Failure (`SubscriptionScreen`)**
   - **Action (Checkout Open):** Focus a USD subscription plan button and press **OK**.
   - **Expected Result:** Paymentwall Hosted Checkout opens inside an `<iframe>` with hashed device UID (`sha256`) and server SKU.
   - **Action (Payment Success):** Complete payment via Paymentwall (live or Paymentwall test card if enabled on merchant account), then press **Verify Payment & Activate** or **Back**.
   - **Expected Result:** Paymentwall sends a signed v3 pingback to `admin-panel/api.php?action=paymentwall_pingback`; app calls `syncDeviceWithPanel()` with a loading spinner (`Loader2`), confirms the server-side entitlement, and unlocks `SourceSetup`.
   - **Action (Payment Failure / Cancelled):** Close or fail checkout and press **Verify Payment & Activate**.
   - **Expected Result:** Server reports no active entitlement; app remains on `SubscriptionScreen` and displays a clear bilingual status message without unlocking.

7. **Reviewer Code Activation (`SubscriptionScreen`)**
   - **Action:** Focus the Activation / Reviewer Code input, press **OK**, enter `[[TODO: REVIEWER_CODE]]`, navigate to **Activate Code**, and press **OK**.
   - **Expected Result:** Loading spinner displays; server validates the reviewer code (checking `max_uses`, `expires_at`, `revoked`), creates an entitlement, and opens `SourceSetup`.

8. **Adding an Xtream Line (`SourceSetup`)**
   - **Action:** Select Xtream Codes, enter Server URL, Username, and Password using D-Pad + Virtual Keyboard, and press **Connect**.
   - **Expected Result:** Loading cue displays; profile metadata (`id, name, type, serverUrl`) is saved to `localStorage` WITHOUT saving `password` (password stays in session memory only). App opens `HomeHub`.

9. **4-Way D-Pad Navigation on `HomeHub` & `Browser` (Zero Favorites in TV Build)**
   - **Action:** On `HomeHub`, press **Up**, **Down**, **Left**, and **Right** (and test Magic Remote pointer hover) across the simplified 4-icon top bar (`Search`, `EPG`, `Sync`, `Server` — each >= 75x75px), the 4 main Flexbox tiles (`LIVE TV`, `VOD`, `SERIES`, `SETTINGS`), and the local **Continue Watching** row (when items exist). Note: Multi-Screen, OTA Update, and Favorites (Heart) are excluded from the TV build. Open `LIVE TV`, `VOD`, and `SERIES` and navigate cards with 4-way D-Pad.
   - **Expected Result:** Focus moves to every visible control without trapping or freezing, every focused element shows a visible focus ring, NO Favorites (Heart) button exists in the top bar, sidebar, or on any movie, series, or live channel card in TV build, and the remote never treats any inner card element as a separate item. *(Runtime verification status: `not verified` in offline sandbox — run `npm run verify:focus`.)*

10. **In-Player Full Channel List Overlay During Live Playback (`Player` + `ChannelListOverlay`)**
    - **Action:** Open a Live TV channel so video playback starts (Skeleton loader displays while catalog loads; 4-second EPG Info Banner appears on channel start; screen stays awake during playback; CH+/CH-, number keys 0-9, Last Channel button, and 75x75px Play/Pause OSD all work via D-Pad and Magic Remote). Press D-Pad to reveal controls and navigate from all 4 directions to the **قائمة القنوات / Channels** button (`#ar-player-channels-btn`), then press **OK**.
    - **Expected Result:** `ChannelListOverlay` opens with `role="dialog"` and `data-tv-modal="true"` while live video continues playing uninterrupted behind it. The full channel list is accessible (not capped at 60), the currently playing channel is clearly marked and receives initial focus.
    - **Action (Switch Channel):** Press **Up/Down** inside the overlay to another channel and press **OK**.
    - **Expected Result:** Playback switches to the selected channel and the overlay closes.
    - **Action (Back Key):** Reopen `ChannelListOverlay`, then press hardware **Back** (`keyCode 461` / `10009`).
    - **Expected Result:** Overlay closes without exiting `Player`, playback stays on the current channel, and focus returns to the **Channels** button. *(Runtime verification status: `not verified` in offline sandbox — run `npm run verify:focus`.)*

11. **Restart Persistence & Session Password Prompt**
    - **Action:** Press **Back** on `HomeHub`: on LG webOS (23–25), the app returns directly to TV Home (`webOSSystem.platformBack()` / `close()`); on Samsung Tizen, the Exit Confirmation modal opens. Also verify that disconnecting the network displays the **No Internet Connection** popup with a focusable **Retry** button, and **Settings → Sleep Timer** offers 30/60/90 minute options.
    - **Expected Result:** App restores subscription status via `syncDeviceWithPanel()` without re-subscribing. When opening an Xtream section, app shows the Session Credentials prompt (because passwords are not stored in `localStorage`).

12. **Reset License (Reviewer Re-Test)**
    - **Action:** Open **Settings** → **Legal & Privacy** → select **إعادة تعيين الترخيص (Reset License)** and press **OK**.
    - **Expected Result:** Local license and `X-Device-Token` are cleared and the app returns to `SubscriptionScreen` so the reviewer can repeat the flow from scratch.
