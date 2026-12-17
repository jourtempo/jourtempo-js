export declare const BASE_URL: string;
export interface Options { rafraichir?: boolean; fetchImpl?: typeof fetch; maintenant?: Date }
export type Couleur = "bleu" | "blanc" | "rouge";
export declare function tempo(options?: Options): Promise<any>;
export declare function ejp(options?: Options): Promise<any>;
export declare function pp(options?: Options): Promise<any>;
export declare function couleurAujourdhui(options?: Options): Promise<Couleur | "inconnu">;
export declare function couleurDemain(options?: Options): Promise<Couleur | "inconnu">;
export declare function joursRestants(couleur?: Couleur, options?: Options): Promise<number | null>;
export declare function ejpAujourdhui(options?: Options): Promise<boolean | null>;
export declare function ejpDemain(options?: Options): Promise<boolean | null>;
export declare function ppDemain(options?: Options): Promise<boolean | null>;
export declare function attribution(fichier?: "tempo.json" | "ejp.json" | "pp.json", options?: Options): Promise<string>;
export declare function viderCache(): void;
/** Source injoignable ou réponse illisible, sans réponse précédente en mémoire (levée par tempo(), ejp(), pp(), attribution()). */
export declare class JourTempoErreur extends Error {}
