import { RoomPage, roomMetadata } from '../../_room-route/roomRoute';

/**
 * A person's page, at `/r/<room>/people/<person>`, which the room shows from the layout. A person
 * segment that names nobody on the bill isn't a broken link: the person may have been removed, so
 * the room says so, with the way to People.
 */
export default RoomPage;

export const generateMetadata = roomMetadata;
