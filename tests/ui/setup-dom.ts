import { JSDOM } from "jsdom";

declare global {
	var __UI_SDK_STRICT__: boolean | undefined;
	var __WARMADAI_DOM_READY__: boolean | undefined;
}

if (!globalThis.__WARMADAI_DOM_READY__) {
	const dom = new JSDOM(
		"<!doctype html><html><head></head><body></body></html>",
		{
			url: "http://localhost:3000/kasir",
		},
	);

	const win = dom.window;

	const overrides: Record<string, unknown> = {
		window: win,
		document: win.document,
		navigator: win.navigator,
		location: win.location,
		AbortController: win.AbortController,
		AbortSignal: win.AbortSignal,
		DOMException: win.DOMException,
		Event: win.Event,
		CustomEvent: win.CustomEvent,
		EventTarget: win.EventTarget,
		UIEvent: win.UIEvent,
		MouseEvent: win.MouseEvent,
		KeyboardEvent: win.KeyboardEvent,
		FocusEvent: win.FocusEvent,
		InputEvent: win.InputEvent,
		PointerEvent: win.PointerEvent ?? win.MouseEvent,
		getComputedStyle: win.getComputedStyle.bind(win),
		localStorage: win.localStorage,
		sessionStorage: win.sessionStorage,
		requestAnimationFrame: (cb: FrameRequestCallback) =>
			setTimeout(() => cb(Date.now()), 0),
		cancelAnimationFrame: (id: number) => clearTimeout(id),
	};

	for (const [key, value] of Object.entries(overrides)) {
		Object.defineProperty(globalThis, key, {
			value,
			configurable: true,
			writable: true,
		});
	}

	for (const key of Object.getOwnPropertyNames(win)) {
		if (key in globalThis || key in overrides) continue;
		const desc = Object.getOwnPropertyDescriptor(win, key);
		if (!desc) continue;
		try {
			Object.defineProperty(globalThis, key, {
				...desc,
				configurable: true,
			});
		} catch {
			// Skip non-configurable host properties
		}
	}

	win.matchMedia = (query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: () => {},
		removeListener: () => {},
		addEventListener: () => {},
		removeEventListener: () => {},
		dispatchEvent: () => false,
	});

	win.HTMLElement.prototype.showPopover = () => {};
	win.HTMLElement.prototype.hidePopover = () => {};
	win.Element.prototype.getAnimations = () => [];
	win.Element.prototype.scrollIntoView = () => {};
	win.Element.prototype.checkVisibility = () => true;
	win.Element.prototype.getClientRects = () => [] as unknown as DOMRectList;
	win.document.elementFromPoint = () => null;
	win.document.elementsFromPoint = () => [];

	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};

	win.document.head.append(
		Object.assign(win.document.createElement("style"), {
			textContent: "[popover] { display: block !important }",
		}),
	);

	globalThis.__UI_SDK_STRICT__ = true;
	globalThis.__WARMADAI_DOM_READY__ = true;
}
