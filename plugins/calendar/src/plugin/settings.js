// Settings for the Google Calendar plugin, drawn by tools/plugin.js and core/js/settings_page.js.
var configs = require('../../../../core/js/config');

function pad2(n) { return n < 10 ? '0' + n : String(n); }
function clockTime(sec) {
  var d = new Date(sec * 1000);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function many(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

// info: { signedIn, email, calendars, lastSyncAt, lastError, upcomingCount, internetBlocked, timelineDenied }
module.exports = function (info) {
  info = info || {};
  var sections = [];

  if (!info.signedIn) {
    sections.push({
      title: 'Google account',
      text: 'Syncs directly with Google Calendar every minute via OAuth, bypassing iOS calendar fetch.\n\n' +
        'After signing in, open Settings, Plugins, Preferred sources in the Pebble app and pick Google Calendar for calendar/event.',
      settings: [
        configs.button('signin', 'Sign in with Google', 'Connect your Google Calendar via OAuth')
      ]
    });
  } else {
    var status = [info.email ? 'Signed in as ' + info.email + '.' : 'Signed in to Google.'];
    if (info.lastSyncAt) {
      status.push('Last synced at ' + clockTime(info.lastSyncAt) + ' (' + many(info.upcomingCount || 0, 'upcoming event') + ').');
    }
    if (info.lastError) status.push('Last check: ' + info.lastError);
    status.push('In the Pebble app, open Settings, Plugins, Preferred sources and pick Google Calendar for calendar/event.');

    sections.push({
      title: 'Google account',
      text: status.join('\n\n'),
      settings: [
        configs.button('sync', 'Sync now', 'Refresh calendars and upcoming events'),
        configs.button('signout', 'Sign out', 'Disconnect and clear cached events', { sure: 'Sign out? Press again' })
      ]
    });

    if (info.calendars && info.calendars.length) {
      sections.push({
        title: 'Calendars',
        text: 'Your selected Google calendars, unless you tick specific ones.',
        settings: [{
          id: 'calendars',
          kind: 'many',
          name: '',
          def: [],
          options: info.calendars.map(function (c) {
            return { id: c.id, name: c.name, sub: c.primary ? 'Primary' : '' };
          })
        }]
      });
    }

    sections.push({
      title: 'Events',
      settings: [
        configs.choice('declined', 'Declined events', [
          ['hide', 'Hide'],
          ['show', 'Show']
        ])
      ]
    });

    sections.push({
      title: 'Watch timeline',
      text: 'Optionally push upcoming events (next 3 days) straight to your watch timeline. ' +
        'Turn off Pebble\'s built-in calendar pins in Settings, Calendar to avoid duplicates.' +
        (info.timelineDenied ? '\n\nTimeline permission is turned off. Allow Timeline on this plugin\'s page in the Pebble app.' : ''),
      settings: [
        configs.choice('pins', 'Timeline pins', [
          ['off', 'Off'],
          ['on', 'On']
        ]),
        configs.choice('reminders', 'Event reminders', [
          ['on', 'On'],
          ['off', 'Off']
        ], { when: ['pins', ['on']], sub: 'Uses your Google Calendar popup reminders' })
      ]
    });
  }

  return configs.config('Google Calendar', sections);
};
