// Content script, registered by bg.js (syncOnboarding) only while the ⚙️
// Onboarding page switch is on, at document_start — before any page
// script. Both onboarding pages redirect home without this flag (normally
// set only at sign-up) and clear it after one showing: bns-web-revamp2024's
// /onboarding on read, WordPress /onboarding2/ on leaving. Setting it on
// every load keeps both revisitable. Isolated world, but localStorage is
// the page's own.
localStorage.setItem("show_onboarding_page", "true");
