import { RoomPage, roomMetadata } from '../_room-route/roomRoute';

/** The room's People page, at `/r/<room>/people`, which the room shows from the layout. */
export default RoomPage;

export const generateMetadata = roomMetadata;
