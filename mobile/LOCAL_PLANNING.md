# Local planning on Android

The React Native app stores planning data in its existing SQLite database. Focus history, scheduled slots, repeat rules, templates, notification preferences, and imported events stay on the phone.

## Focus and scheduling

Open Focus Timer from Home. Choose a task or free focus, then start the timer. Timer settings change the focus and break lengths. Android runs the countdown in a foreground service and restores its saved end time when the app opens. Completed focus sessions are transferred into SQLite when the app is active. Resetting discards the session.

Task details offers **Suggest time** for tasks with deadlines. Suggestions use 30-minute blocks, the working hours in Profile, scheduled tasks, and imported calendar events. A higher-priority task gets a provisional slot before lower-priority tasks. Suggestions search up to 90 days ahead.

## Repeats and templates

Set a repeat rule in task details. Completing an occurrence creates its next occurrence. Weekly rules require at least one weekday. Monthly rules keep the original day where possible. Task details offers occurrence and series actions. Series edits preserve each occurrence's date and leave completed task content unchanged.

Save a task as a template from its details. Open Task templates on the Tasks tab to create a task from a template.

## Notifications and widget

Enable planning notifications in Profile and save the settings. Android may ask for notification permission. Date-only deadlines use 09:00. Precise alarms are optional and require Android's special alarm access where applicable. Without it, Android may delay alarms. The app restores scheduled alarms after reboot and updates them when local tasks change.

Add the ASTA widget from the Android launcher widget picker. It reads today's local tasks, refreshes when the app changes tasks, and requests a 30-minute system refresh. Android may defer periodic refreshes to conserve battery. Tap a task to open its details or use Open ASTA to open Tasks.

## Device calendar

In Calendar, choose a visible device calendar and use Import or Export. Android asks for calendar access when needed. The selected Google account and calendar must already be available through Android's calendar provider. Export requires a writable calendar and uses task titles and times only. Unscheduled timed tasks export as 30-minute events starting at their deadline.

Import covers 30 days in the past and 180 days ahead. Imported event IDs and exported task-to-event mappings are kept locally to avoid duplicates. Actions are manual and one-way. Private notes and tags are excluded.
