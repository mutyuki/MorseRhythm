import { mount } from "svelte";
import "./ui/tokens.css";

import App from "./App.svelte";

const target = document.querySelector("#app");

if (!(target instanceof HTMLElement)) {
  throw new Error("起動先の #app が見つかりません");
}

mount(App, { target });
