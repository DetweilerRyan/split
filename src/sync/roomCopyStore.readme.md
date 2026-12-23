# Room copy store

[`roomCopyStore.ts`](roomCopyStore.ts) keeps a phone's copy of a room on the device, and syncs it with a server. The copy is a [shared room](../domain/room/sharedRoom.readme.md), and merges by its rules. It's a spike, and no screen uses it yet.

## How to use it

```ts
const store = await openRoomCopy(roomId, {
  server: connectToConvex(
    { url: convexUrl, roomId },
    {
      askForPass: () => requestRoomToken(fetch, ROOM_PASS_PATH, { room: roomId, userId }),
      scheduler,
      clock: () => Date.now(),
      socket: createDroppableSocket(window),
      post: fetch,
      onSilence: () => undefined,
      onError: reportError,
    },
  ),
  storage: createRoomCopyStorage(window.indexedDB, 'splitsmart-rooms'),
  newPhoneId: sharedRoomIds(randomBytes).phone,
  onError: reportError,
});
store.edit({ kind: 'addPerson', person, name: 'Ana' });
store.state().room.participants; // Ana, at once, whether or not the phone is online
```

- **Handle `openRoomCopy` failing.** It does when the device's storage can't be read.
- **Handle `edit` returning false.** The edit isn't allowed, such as a blank name, and nothing was recorded.
- **Ask the person to update the app when `needsUpdate` is true.** A newer app wrote something this one can't read. Changes still show, but may not be saved on the device.
- **Show that changes aren't sent yet while `synced` is false.**
- **Make `newPhoneId` random on every call.** The store calls it again when another phone has used its id. Never store what it returns, for the reason [the shared document's README](../utils/shared-document/sharedDocument.readme.md#syncing-and-storing-a-copy) gives.
- **Give each room a `connectToConvex` of its own,** since a [pass](../../convex/README.md#who-may-open-a-room) opens one room. Close it after its store.
- **Show who's here with [room presence](roomPresence.readme.md).** It also keeps the connection alive.

## How it syncs

1. A change shows at once. It's then saved and sent, each in the background.
2. The store watches the server's version. When either side lacks something, it asks for what it lacks, then sends what the server lacks.
3. One sync runs at a time. Changes made during one go together in the next.
4. Each save joins with what's stored, in one transaction, so two tabs of one device keep each other's changes, and can each send what the other left unsent.
5. A failed save or send goes to `onError`, and is tried again at the next change. A failed send is also tried again when the server's version changes.
6. If the server has lost changes this phone holds only as a whole state, `onError` is told once, and the phone never shows as synced. The server takes no whole state from a phone.

## What it can't do

- **Show another tab's change while offline,** until this tab next saves.
- **Sync phone to phone.** `RoomServer` is the only way in.

## How it's tested

- [`roomCopyStore.test.ts`](roomCopyStore.test.ts) runs it over a fake server and fake storage.
- [`convexRoomServer.service.test.ts`](convexRoomServer.service.test.ts) runs it against a real Convex backend.
- [`roomCopyStorage.browser.test.ts`](roomCopyStorage.browser.test.ts) runs its storage on real IndexedDB.
