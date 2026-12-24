import places from '../../server/data/places.json';

/** The game server reads only one file: the places. */
export const readFileSync = () => JSON.stringify(places);
