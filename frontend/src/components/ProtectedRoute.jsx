import { useContext } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AuthContext } from "../context/auth-context";

function ProtectedRoute({children, adminOnly= false}){
    const {user, loading} = useContext(AuthContext)
    const location = useLocation()

    if(loading){
        return <p>Loading...</p>
    }

    if (!user){
        return <Navigate to="/" replace state={{ from: location }} />;
    }

    if (adminOnly && !user.is_admin){
        return <Navigate to="/profile"/>
    }

    console.log(user);

    return children;
}

export default ProtectedRoute;
