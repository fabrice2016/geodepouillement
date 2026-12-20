// @ts-nocheck
/* Coupes imprimables : réglages par défaut et descriptions des panneaux de réglage (données seules, sans calcul) */

const INTERP_PAL = ['#efe3bd', '#dcc387', '#b98d52', '#7a5230'];
const EC_GRP = { pressio:'pm', forage:'mwd', cpt:'in', spt:'in', pdg:'in', scisso:'in', w:'in', atterberg:'in' };
const CP_HALO = ' stroke="#fff" stroke-width=".55" paint-order="stroke" stroke-linejoin="round" font-weight="600"';
const CP_DEF = { nomMode:'auto', fs:1, lw:1, font:'Arial, Helvetica, sans-serif', margin:8, th:15, wAx:9, wCo:9, wLi:0, wNm:0, wFo:0, nmCol:true, wEau:8, wEch:14, wTc:12, step:0.5, grid:true, gridCol:'#cccccc', gridDash:false, vgrid:true, vgridCol:'#dddddd', calLab:true, litNames:true, litOp:0.75, waterCol:'#0369a1', litFig:true, hdr:true, hLogo:true, hForage:true, hBox:true, legend:true, foot:true };
const CP_LABEL = { ax:'Profondeurs', co:'Altitude NGF', fo:'Formation (si saisie)', li:'Lithologie', nm:'Faciès', ea:'Niveau d\'eau', ec:'Échantillons', tc:'Taux de carottage' };
const CP_GRP = { eq:'Équipement de forage', mwd:'Paramètres de forage', pm:'Pressiomètre', in:'Autres essais en place / labo', lab:'Autres essais en place / labo' };

const CP_GF_LOOK = [
  ['Texte et traits', [['fs','Taille du texte (×)','range',0.6,1.8,0.05],['lw','Épaisseur des traits (×)','range',0.5,2.5,0.1],['font','Police','sel',[['Arial, Helvetica, sans-serif','Arial'],['Times New Roman, serif','Times'],['Courier New, monospace','Courier'],['Verdana, sans-serif','Verdana']]]]],
  ['Largeur des colonnes', [['th','Hauteur des en-têtes (mm)','num',10,26],['wAx','Profondeur (mm)','num',6,16],['wCo','Altitude (mm)','num',6,16],['wLi','Lithologie (mm, 0 = auto)','num',0,60],['wNm','Faciès (mm, 0 = auto)','num',0,60],['wFo','Formation (mm, 0 = auto)','num',0,60],['wEau','Eau (mm)','num',5,20],['wEch','Échantillons (mm)','num',8,30],['wTc','Taux de carottage (mm)','num',8,30]]],
  ['Grille', [['grid','Lignes horizontales','ck'],['gridCol','Couleur des lignes horizontales','color'],['vgrid','Lignes verticales dans les pistes','ck'],['vgridCol','Couleur des lignes verticales','color'],['gridDash','Grille en pointillés','ck']]],
  ['Eau et étalonnage', [['waterCol','Couleur du niveau d\'eau','color'],['calLab','Valeurs d\'étalonnage sur la coupe','ck']]]
];
const CP_GF_HEAD = [['hdr','En-tête','ck'],['hLogo','… logo et dossier','ck'],['hForage','… bloc forage','ck'],['hBox','… cadre Paramètres de forage','ck'],['legend','Légende','ck'],['foot','Date et pagination','ck']];
const CP_GF_LIT = [['nomMode','Noms affichés','sel',[['auto','Comme l\'application'],['strat','Formation'],['litho','Faciès']]],['litFig','Afficher les figurés','ck'],['litNames','Afficher les noms des faciès','ck'],['nmCol','Noms dans une colonne « Faciès »','ck'],['litOp','Opacité des couleurs','range',0.2,1,0.05]];
/* apparence par défaut des pistes (modifiable piste par piste ; « Réinitialiser » y revient) */
const CP_TDEF = { area: { fillMode:'solid', cal:false, calCol:'#0b0a0a', op:0.5 } };
const CP_TF = {
  common: [['title','Titre','text'],['unit','Unité / sous-titre','text'],['col','Couleur','color'],['op','Opacité','range',0.1,1,0.05],['min','Échelle min (vide = auto)','numo'],['max','Échelle max (vide = auto)','numo'],['tick','Pas des graduations (vide = auto)','numo'],['w','Largeur (mm, vide = auto)','numo'],['hatch','Bande hachurée d\'en-tête','ck1']],
  area: [['fillMode','Style de remplissage','sel',[['grad','Dégradé'],['solid','Uni, courbe noire'],['solidc','Uni, courbe de même couleur'],['none','Sans remplissage']]],['cal','Étalonnage début → fin (valeurs et trait)','ck1'],['calLine','Trait reliant le début et la fin','ck1'],['etalC','Courbes d\'étalonnage (début, fin)','ck1'],['zones','Vides, décompressions et ajouts de tiges','ck1'],['calCol','Couleur de l\'étalonnage','color','#e11d48'],['mean','Ligne de moyenne','ck1'],['maxLine','Ligne de maximum','ck1'],['badge','Badge de profondeur finale','ck1'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  pts: [['labels','Valeurs affichées','ck1'],['line','Relier les points','ck1'],['size','Taille des marqueurs (×)','range',0.5,2.5,0.1],['valfs','Taille des valeurs (×)','range',0.6,2,0.1],['dec','Décimales','numo'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  ell: [['labels','Valeurs affichées','ck1'],['line','Relier les points','ck1'],['fillCol','Couleur des ellipses','color','#ffeb3b'],['size','Taille des ellipses (×)','range',0.5,2,0.1],['valfs','Taille des valeurs (×)','range',0.6,2,0.1],['dec','Décimales','numo'],['lw','Épaisseur du trait (×)','range',0.5,3,0.1]],
  text: [['valfs','Taille du texte (×)','range',0.6,2,0.1]], obs: [['valfs','Taille du texte (×)','range',0.6,2,0.1]], multi: [['lw','Épaisseur du trait (×)','range',0.5,3,0.1]], ann: []
};

export { INTERP_PAL, EC_GRP, CP_HALO, CP_DEF, CP_LABEL, CP_GRP, CP_GF_LOOK, CP_GF_HEAD, CP_GF_LIT, CP_TDEF, CP_TF }
