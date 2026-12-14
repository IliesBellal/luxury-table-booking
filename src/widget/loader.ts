// Point d'entrée de widget/v1.js (vite.widget.config.ts) : démarre le widget
// depuis sa propre balise <script>. Voir widget.ts.

import { API_BASE_URL } from "@/lib/apiBase";
import { bootWidget } from "./widget";

bootWidget(document.currentScript, { apiBase: API_BASE_URL });
