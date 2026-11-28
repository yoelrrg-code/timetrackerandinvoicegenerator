'use strict';

/**
 * Test environment that pins the process time zone before each test file
 * runs, so date tests are deterministic on any machine and OS.
 *
 * Defaults to America/Bogota (UTC-5, no DST). A test file can opt into a
 * different zone with a docblock at the top of the file:
 *
 *   /**
 *    * @jest-environment-options {"timezone": "America/New_York"}
 *    *\/
 *
 * Node.js picks up runtime changes to process.env.TZ, and the environment is
 * constructed per test file, so each file gets its own zone even when Jest
 * reuses a worker process.
 */
const ReactNativeEnv = require('@react-native/jest-preset/jest/react-native-env.js');

const DEFAULT_TIMEZONE = 'America/Bogota';

module.exports = class TimezoneEnvironment extends ReactNativeEnv {
  constructor(config, context) {
    super(config, context);
    const options = config.projectConfig.testEnvironmentOptions ?? {};
    process.env.TZ = options.timezone ?? DEFAULT_TIMEZONE;
  }
};
