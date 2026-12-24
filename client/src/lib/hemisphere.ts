/**
 * Which half of the Earth somebody is probably in, from the time zone their
 * own browser is set to. Nothing is asked of anybody, so it is known at once.
 *
 * SOUTH is every zone that lies south of the equator by the coordinates IANA
 * publishes (zone.tab and zone1970.tab, tzdb 2026f), with the older names for
 * the same places from its "backward" file, because browsers still report
 * some: Chrome says America/Buenos_Aires. An old name stands where its place
 * stands. The link beside it can point across the equator: Asmera's goes to
 * Nairobi and Yap's to Port Moresby, and both places are in the north.
 */
export type Hemisphere = "northern" | "southern";

const SOUTH = new Set(
  Object.entries({
    Africa:
      "Blantyre Brazzaville Bujumbura Dar_es_Salaam Gaborone Harare Johannesburg Kigali Kinshasa Luanda Lubumbashi Lusaka Maputo Maseru Mbabane Nairobi Windhoek",
    America:
      "Araguaina Argentina/Buenos_Aires Argentina/Catamarca Argentina/ComodRivadavia Argentina/Cordoba Argentina/Jujuy Argentina/La_Rioja Argentina/Mendoza Argentina/Rio_Gallegos Argentina/Salta Argentina/San_Juan Argentina/San_Luis Argentina/Tucuman Argentina/Ushuaia Asuncion Bahia Belem Buenos_Aires Campo_Grande Catamarca Cordoba Coyhaique Cuiaba Eirunepe Fortaleza Guayaquil Jujuy La_Paz Lima Maceio Manaus Mendoza Montevideo Noronha Porto_Acre Porto_Velho Punta_Arenas Recife Rio_Branco Rosario Santarem Santiago Sao_Paulo",
    Antarctica: "Casey Davis DumontDUrville Macquarie Mawson McMurdo Palmer Rothera South_Pole Syowa Troll Vostok",
    Asia: "Dili Jakarta Jayapura Makassar Pontianak Ujung_Pandang",
    Atlantic: "South_Georgia St_Helena Stanley",
    Australia:
      "ACT Adelaide Brisbane Broken_Hill Canberra Currie Darwin Eucla Hobart LHI Lindeman Lord_Howe Melbourne NSW North Perth Queensland South Sydney Tasmania Victoria West Yancowinna",
    Brazil: "Acre DeNoronha East West",
    Chile: "Continental EasterIsland",
    Indian: "Antananarivo Chagos Christmas Cocos Comoro Kerguelen Mahe Mauritius Mayotte Reunion",
    Pacific:
      "Apia Auckland Bougainville Chatham Easter Efate Enderbury Fakaofo Fiji Funafuti Galapagos Gambier Guadalcanal Kanton Marquesas Nauru Niue Norfolk Noumea Pago_Pago Pitcairn Port_Moresby Rarotonga Samoa Tahiti Tongatapu Wallis",
    US: "Samoa",
  }).flatMap(([area, places]) => places.split(" ").map((place) => `${area}/${place}`)),
)
  .add("NZ")
  .add("NZ-CHAT");

/** North for a zone that says nothing about where it is ("UTC"): most people live there, and the page lets them switch. */
export function hemisphereOf(timeZone: string | undefined): Hemisphere {
  return timeZone && SOUTH.has(timeZone) ? "southern" : "northern";
}
