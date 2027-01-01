import { api } from './api';
import { config } from './config';

/** The website behind this app: same host as the API in test builds, else the configured site. */
export const webBase = (): string => (config.serverSwitch ? api.serverUrl.replace(/\/api\/v\d+$/, '') : config.webUrl);
