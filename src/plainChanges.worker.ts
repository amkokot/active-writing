import {plainChanges} from "./plainChanges";
self.onmessage=e=>self.postMessage(plainChanges(e.data.base,e.data.text));
