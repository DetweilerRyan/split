import { RoomPage, roomMetadata } from './_room-route/roomRoute';

/** The room at `/r/<room>`, which the layout shows. */
export default RoomPage;

export const generateMetadata = roomMetadata;
