import axios from "axios";
import { supabase } from "../lib/supabase";

const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5001/api",
});

http.interceptors.request.use(async (config) => {
    const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
    if (data.session?.access_token) {
        config.headers.Authorization = `Bearer ${data.session.access_token}`;
    }
    return config;
})

export default http;
