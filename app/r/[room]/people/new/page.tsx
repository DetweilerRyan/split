import { RoomPage, roomMetadata } from '../../_room-route/roomRoute';

/** The page that adds someone, at `/r/<room>/people/new`, which the room shows from the layout. */
export default RoomPage;

export const generateMetadata = roomMetadata;
