import { json } from "../_lib.js";
export const onRequestGet = ({ data }) => json({ name: data.who.name, email: data.who.email, role: data.who.role, lang: data.who.lang, mustChange: !!data.who.mustChange, password: !!data.who.pw });
