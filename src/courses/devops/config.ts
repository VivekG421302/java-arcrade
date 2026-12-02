// TEMPORARY, for testing the course: while `unlockAll` is true no DevOps lesson is locked. Stages open without finishing the one before,
// labs open in any order, chaos labs and the quiz open without finishing the labs, and the story card no longer hides the technical parts.
// Set it back to false (one line) to restore the real progression. The headless verifier (npm run verify:devops) switches it off by itself.
export const devopsAccess = { unlockAll: true }
