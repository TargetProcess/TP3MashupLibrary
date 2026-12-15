tau.mashups.addModule('SyncTimeMenu/SyncTimeMenu.config', {
    // How often the numbers are refreshed, in minutes.
    updateIntervalMinutes: 5,

    // Colors of the average sync time:
    // up to greenUpToSeconds - green, up to orangeUpToSeconds - orange, above - red.
    greenUpToSeconds: 180,
    orangeUpToSeconds: 600,

    // One button in the header per integration profile, in this order (left to right).
    //   label     - text before the time
    //   profileId - id of the integration profile
    //
    // While this list is empty, nothing is shown in the header. Open the browser console:
    // the mashup prints a table with the ids and names of all integration profiles.
    //
    // Example:
    // { label: 'Jira Sync Time:', profileId: '00000000-0000-0000-0000-000000000000' }
    items: []
});
