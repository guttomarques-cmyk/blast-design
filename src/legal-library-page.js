import {registerPwaUpdate} from "./pwa-update.js";
import {mountLegalLibrary} from "./legal-library.js";
registerPwaUpdate();
mountLegalLibrary(document.getElementById("legal-library-root"));
