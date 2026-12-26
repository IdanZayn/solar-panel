const USERS = [

    {

        username:"admin",

        password:"admin"

    },

    {

        username:"operator",

        password:"operator123"

    }

];

function login(){

    const username=document.getElementById("username").value.trim();

    const password=document.getElementById("password").value;

    const user=USERS.find(u=>

        u.username===username &&

        u.password===password

    );

    if(!user){

        document.getElementById("msg").innerHTML="Username / Password salah";

        return;

    }

    sessionStorage.setItem("login","true");

    sessionStorage.setItem("username",username);

    location.href="admin.html";

}