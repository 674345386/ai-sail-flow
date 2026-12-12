import file from '../shared/launchpad-background-defaults.json';
import { backgroundDefaultsSchema } from '../shared/landing-playground';

const result = backgroundDefaultsSchema.partial().safeParse(file);
export const launchpadBackgroundDefaults = result.success ? result.data : {};
