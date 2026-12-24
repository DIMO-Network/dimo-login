# 🧩 Guide: Adding a New UIState

Since navigation is not managed through a react router, we use a UI State based rendering system.

This guide covers how to introduce a new UI screen in the DIMO Webapp using the `uiState`-based rendering system. It also explains how to pass data to the new component via `componentData` instead of prop drilling.

---

## 🪟 Step 1 — Define the New UIState

Open `src/enums/state.ts` and add your new enum entry:

```tsx
export enum UiStates {
  ...
  MY_NEW_VIEW = 'MY_NEW_VIEW',
}
```

## 🧱 Step 2 — Create the Component

Create a new file in the appropriate folder inside `components/`, for example:

`components/Vehicles/MyNewVehicleComponent.tsx`

Standard React component — can be a form, flow step, confirmation, etc. Build it from the design-system primitives in `src/components/ui` so it matches the other screens:

```tsx
import { ActionBar, Button, Screen, ScreenHeader } from '../ui';
import { useT } from '../../i18n';

export const MyNewVehicleComponent = () => {
  const t = useT();
  return (
    <Screen
      actions={
        <ActionBar>
          <Button onClick={onContinue}>{t('common.continue')}</Button>
        </ActionBar>
      }
    >
      <ScreenHeader title={t('my_view.title')} />
      …
    </Screen>
  );
};
```

- `ScreenHeader` (or `DoneHeader` for a result) renders the `h1` (marked `data-screen-heading`) that `FocusScreenHeading` focuses once the screen has loaded. Use one per screen.
- `ActionBar` stays pinned at the bottom of the popup. A disabled button says why with `disabledReasonId` pointing at the bar's `hint`.
- While the screen signs or sends something, show it on the button (`loading`, `loadingLabel`) and call `setBusy(true)` from `useUIManager` so Back hides until it's done.
- Every string goes in `src/i18n/locales/en.ts`, `ja.ts` and `es.ts` (see `i18n.md`). The locales test fails if Japanese or Spanish is missing a key.

## 🧩 Step 3 — Render It in App.tsx

Screens load when they're shown, so the first screen doesn't download them. Give the new one a lazy screen in `src/screens.tsx`, and export it:

```tsx
const screens = {
  …
  [UiStates.MY_NEW_VIEW]: lazyScreen(() =>
    import('./components/Vehicles/MyNewVehicleComponent').then((m) => ({
      default: m.MyNewVehicleComponent,
    })),
  ),
};

export const MyNewVehicleComponent = screens[UiStates.MY_NEW_VIEW];
```

`lazyScreen` keeps the loaded module, so a screen in `preloadScreens` shows without a loading screen, and it turns a chunk that doesn't load into `ChunkLoadError`, which reloads the page once to pick up the current build.

Then import it from `./screens` (never from its own file) and add it to the `componentMap` in `App.tsx`; `AppShell` wraps it, with a loading screen while its chunk loads and an error screen if it can't:

`[UiStates.MY_NEW_VIEW]: <MyNewVehicleComponent />,`

If wallet code (`viem`, `@turnkey/*`, `turnkeyService`, …) reaches the first screen through a static import, `npm run build` fails and lists the modules.

Then list it in `docs/flows.md`: how it's reached, what it signs and what the app is told.

## ⚙️ Step 4 — Trigger the UIState

To navigate to your new view, update the uiState via the global setter (exposed from UIManagerContext):

`setUiState(UiStates.MY_NEW_VIEW);`

You can call this after a user action, during payload parsing, or inside a flow handler.

## 📦 Optional — Passing Data with componentData

Instead of passing props deeply through multiple layers, use componentData to store and retrieve view-specific data:

Adding a vehicle does this: the lookup on `ADD_VEHICLE` hands what was typed to the next screen.

```tsx
const { setComponentData, setUiState } = useUIManager();
setComponentData({ makeModel, modelYear, vinNumber, country });
setUiState(UiStates.COMPATIBILITY_CHECK, { setBack: true });
```

The next screen reads it:

```tsx
const { componentData } = useUIManager();
const { makeModel, modelYear, vinNumber, country } = componentData;
```

`componentData` lives in memory, so it doesn't survive a sign-in at another site (Google, Apple, Tesla) or a reload.
