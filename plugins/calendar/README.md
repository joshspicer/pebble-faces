# Google Calendar plugin

A Pebble plugin that serves `calendar/event` directly from Google Calendar via Google OAuth (`Pebble.oauth`) and incremental `syncToken` polling every 60 seconds, bypassing iOS EventKit fetch delays. Optionally pushes upcoming events and popup reminders to the watch timeline (`Pebble.insertTimelinePin`).

## OAuth connector setup

The plugin declares the `"google-calendar"` OAuth connector in `package.json` without shipping any client secret in the `.pbw`. Configure the connector once after creating the plugin listing (`python3 tools/release.py first plugin-calendar`):

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), enable the **Google Calendar API** and create an **OAuth 2.0 Client ID** (Web application).
2. Add the Pebble appstore OAuth broker callback as an authorized redirect URI:
   ```
   https://appstore-api.repebble.com/api/oauth/broker/callback
   ```
3. Configure the connector in the [Pebble Developer Dashboard](https://developer.repebble.com/dashboard) (on the plugin's OAuth connector page) or via the CLI:
   ```bash
   cd plugins/calendar
   pebble oauth-connector set --slug google-calendar \
     --provider-label "Google Calendar" \
     --authorize-url "https://accounts.google.com/o/oauth2/v2/auth?access_type=offline&prompt=consent" \
     --token-url "https://oauth2.googleapis.com/token" \
     --scopes "https://www.googleapis.com/auth/calendar.readonly" \
     --token-auth-style body \
     --token-request-format form \
     --client-id "<YOUR_GOOGLE_CLIENT_ID>"
   ```
   *(If setting up in the Developer Dashboard instead, set `authorize_params` to `{"access_type": "offline", "prompt": "consent"}` so Google issues a refresh token.)*

## Using on Pebble

1. Install the plugin and open its settings page in the Pebble app.
2. Tap **Sign in with Google**, then choose which calendars to include (or leave unticked to follow your selected Google calendars).
3. In the Pebble app, open **Settings → Plugins → Preferred sources** and select **Google Calendar** for `calendar/event`.
4. *(Optional)* Turn on **Timeline pins** in plugin settings (and disable Pebble's built-in calendar pins in **Settings → Calendar** to avoid duplicate pins).
