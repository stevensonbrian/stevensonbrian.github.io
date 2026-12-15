/** The site's interface text, loaded from content/site.yaml (edit the words there). */
import data from '../../content/site.yaml';
import { parseSite } from './siteSchema';

export * from './siteSchema';
export const site = parseSite(data);
