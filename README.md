# ActionBoard for Thunderbird

Turn tagged email into an action queue in Thunderbird. See which messages need attention, work through them on a board, and revisit completed actions later.

## Install

The add-on manifest declares Thunderbird 115 or later. Download the `.xpi` from the project's Releases page. In Thunderbird, open **Add-ons and Themes**, open the gear menu, and select **Install Add-on From File**. Launch **ActionBoard** from the Spaces Toolbar.

## Use the board

1. Open ActionBoard's settings and choose a Thunderbird tag to track. You can limit the queue to selected folders.
2. Apply that tag to messages you want to track. Use the board's search, date controls, and folder grouping to work through the queue.
3. Choose **Complete** on a card to remove the tracked tag and save the action in **Completed**. You can also configure a destination folder for completed mail.

ActionBoard can preview message content and open messages in Thunderbird. It follows Thunderbird's theme and can use custom colors and fonts from the optional Thunderbird Theme Studio add-on.

## Data and permissions

ActionBoard reads accounts, folders, and tagged mail to display the queue. It modifies message tags when you complete an action and moves messages if you've configured a destination folder. Completion history is stored locally in the Thunderbird profile and includes the sender, subject, and message text.

## Build from source

There is no compilation step. From a Git checkout with a committed revision:

```sh
git archive --format=zip --output=../ActionBoard.xpi HEAD
```

The root of the archive must contain `manifest.json`. When publishing the `.xpi`, link the release to its corresponding source revision.

## Credits and license

ActionBoard builds on [MailBoard by aki](https://reviewers.addons.thunderbird.net/ms/thunderbird/addon/mailboard/). The source is available under the [Mozilla Public License 2.0](LICENSE).
# actionboard
