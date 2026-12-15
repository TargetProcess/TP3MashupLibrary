/*global tau*/
tau.mashups
    .addDependency('jQuery')
    .addDependency('app.path')
    .addDependency('app.bus')
    .addDependency('tau/api/access-token/v2')
    .addDependency('SyncTimeMenu/SyncTimeMenu.config')
    .addMashup(function($, appPath, appBus, accessToken, config) {
        'use strict';

        // A config value must be a positive finite number, otherwise the default is used.
        const positiveNumber = (value, fallback) => {
            const number = Number(value);
            return Number.isFinite(number) && number > 0 ? number : fallback;
        };

        // At most one request per minute, whatever the config says.
        const UPDATE_INTERVAL = Math.max(1, positiveNumber(config.updateIntervalMinutes, 5)) * 60 * 1000;
        const GREEN_UP_TO = positiveNumber(config.greenUpToSeconds, 180);
        const ORANGE_UP_TO = positiveNumber(config.orangeUpToSeconds, 600);

        const PROFILES_URL = `${appPath.get()}/svc/work-sharing-v2/profiles`;
        const STATISTICS_URL = `${PROFILES_URL}/statistics`;
        const STYLES_ID = 'sync-time-menu__styles';

        const STYLES = `<style type="text/css" id="${STYLES_ID}">
            .sync-time-menu__label {white-space: nowrap;}
            .sync-time-menu__value {margin-left: 5px; font-weight: var(--FontWeightSemibold, 600); white-space: nowrap;}
            .sync-time-menu__value[data-color='green'] {color: rgb(96, 165, 84) !important;}
            .sync-time-menu__value[data-color='orange'] {color: rgb(255, 172, 28) !important;}
            .sync-time-menu__value[data-color='red'] {color: rgb(174, 48, 74) !important;}
        </style>`;

        const asArray = (value) => (Array.isArray(value) ? value : []);
        const isNumber = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
        const isAttached = ($el) => $.contains(document.documentElement, $el[0]);

        const api = (url) =>
            Promise.resolve(accessToken.get()).then((token) =>
                $.ajax({url, method: 'GET', headers: {Authorization: `Bearer ${token}`}})
            );

        // ---------- formatting ----------

        function formatTime(seconds) {
            if (!isNumber(seconds)) {
                return '--';
            }
            const total = Math.round(seconds);
            if (total < 60) {
                return `${total} sec`;
            }
            if (total < 3600) {
                return `${Math.floor(total / 60)} min`;
            }
            return `${Math.floor(total / 3600)} hr ${Math.floor((total % 3600) / 60)} min`;
        }

        function getColor(seconds) {
            if (!isNumber(seconds)) {
                return '';
            }
            if (seconds <= GREEN_UP_TO) {
                return 'green';
            }
            if (seconds <= ORANGE_UP_TO) {
                return 'orange';
            }
            return 'red';
        }

        // ---------- header items ----------

        // One header element per configured profile. The label is added as text, never as HTML.
        const items = asArray(config.items)
            .filter((item, index) => {
                const valid = item && typeof item.profileId === 'string' && item.profileId;
                if (!valid) {
                    console.warn(`[Sync Time Menu] items[${index}] is skipped: "profileId" must be a non-empty string.`, item);
                }
                return valid;
            })
            .map((item) => {
                const $el = $('<div class="tau-main-menu__item"></div>');
                $('<span class="sync-time-menu__label"></span>').text(item.label || 'Sync Time:').appendTo($el);
                $('<span class="sync-time-menu__value" data-color="">--</span>').appendTo($el);
                return {profileId: item.profileId, $el};
            });

        // Worst (max) average time among the statistic records of one profile
        function getMaxAverage(statistics, profileId) {
            const times = statistics
                .filter((record) => record.profileId === profileId)
                .map((record) => record.averageProcessingTimeSeconds)
                .filter(isNumber);

            if (!times.length) {
                return {text: '--', color: ''};
            }

            // The color is chosen from the exact value, formatTime rounds it for display only.
            const max = Math.max(...times);
            return {text: formatTime(max), color: getColor(max)};
        }

        function updateItems(statistics) {
            items.forEach((item) => {
                const {text, color} = getMaxAverage(statistics, item.profileId);
                item.$el.find('.sync-time-menu__value').attr('data-color', color).text(text);
            });
        }

        // The tooltip of every button tells whether the shown value is current.
        const setTooltip = (text) => items.forEach((item) => item.$el.attr('title', text));
        const clock = (date) => date.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});

        let lastSuccess = null;
        let stopped = false;
        let timer = null;

        function refresh() {
            // Do not poll for a hidden tab, for a stopped mashup or while the buttons are not on the page.
            if (stopped || document.hidden || !items.some((item) => isAttached(item.$el))) {
                return;
            }

            api(STATISTICS_URL)
                .then((statistics) => {
                    updateItems(asArray(statistics));
                    lastSuccess = new Date();
                    setTooltip(`Updated at ${clock(lastSuccess)}`);
                })
                .catch((error) => {
                    if (error && error.status === 403) {
                        // No access: asking again will not help.
                        stopped = true;
                        clearInterval(timer);
                        setTooltip('You have no access to the sync statistics.');
                        return;
                    }
                    // Keep the last known values and try again on the next tick.
                    setTooltip(
                        lastSuccess
                            ? `The last update failed. The value is from ${clock(lastSuccess)}.`
                            : 'The sync statistics could not be loaded.'
                    );
                });
        }

        // Setup help: with no items configured, print the available profiles to the console.
        function logAvailableProfiles() {
            api(PROFILES_URL)
                .then((profiles) => {
                    console.info('[Sync Time Menu] No items configured. Add a profile id to "items" in the mashup config:');
                    console.table(
                        asArray(profiles).map((profile) => ({
                            profileId: profile.id,
                            name: profile.name,
                            status: profile.status,
                            tool: profile.targetTool && profile.targetTool.type
                        }))
                    );
                })
                .catch(() => {
                    console.info('[Sync Time Menu] No items configured, and the list of integration profiles could not be loaded.');
                });
        }

        // ---------- mounting ----------

        // Safe to call on every "contentRendered": re-attaches the buttons if the menu was redrawn.
        function mount() {
            if (!$(`#${STYLES_ID}`).length) {
                $('head').append(STYLES);
            }

            const $section = $('.tau-main-menu__section:first');
            const isMissing = items.some((item) => !isAttached(item.$el));
            if ($section.length && isMissing) {
                // prepend keeps the order of the arguments
                $section.prepend(...items.map((item) => item.$el));
            }
        }

        let started = false;

        const listener = (bus) => {
            bus.on('contentRendered', () => {
                mount();
                if (started) {
                    return;
                }
                started = true;

                if (!items.length) {
                    logAvailableProfiles();
                    return;
                }
                refresh();
                timer = setInterval(refresh, UPDATE_INTERVAL);

                // A hidden tab skips its updates: catch up when the user comes back.
                document.addEventListener('visibilitychange', () => {
                    if (!document.hidden && (!lastSuccess || Date.now() - lastSuccess.getTime() >= UPDATE_INTERVAL)) {
                        refresh();
                    }
                });
            });
        };

        // Same check as in Workflow Image Streamliner: app.bus can be a promise or the bus itself
        if (appBus.then) {
            appBus.then(listener);
        } else {
            listener(appBus);
        }
    });
