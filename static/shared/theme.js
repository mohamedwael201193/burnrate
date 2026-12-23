// Its own file, so the small surfaces do not pull in the panel's code.
export async function enableTheme(view) {
  try {
    await view.theme.enable();
  } catch { /* not in Forge (dev) */ }
}
