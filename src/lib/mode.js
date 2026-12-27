/** True for the version that runs on this PC with its helper, false for the website. Set by IS_PERSONAL when the page is built. */
export const PERSONAL = typeof __PERSONAL__ === 'undefined' || __PERSONAL__;
