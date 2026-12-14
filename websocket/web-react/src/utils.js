// web-react/src/utils.js
// Petits helpers partagés (formatage d'horodatage).
// Utilisé par les composants ChatList et ChatWindow.
export const timeOf = (value) => new Date(value || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
