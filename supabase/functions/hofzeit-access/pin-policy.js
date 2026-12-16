// Shared by the browser and the Edge Function; no account secrets belong here.
export const isValidOwnPin = (pin) => /^\d{4,12}$/.test(pin) && pin !== "1234";
