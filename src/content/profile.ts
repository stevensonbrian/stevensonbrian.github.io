/**
 * The portfolio content, loaded from content/profile.yaml (edit the words
 * there). Types, section order and the validator live in ./schema.
 */
import data from '../../content/profile.yaml';
import { parseProfile } from './schema';

export * from './schema';
export const profile = parseProfile(data);
