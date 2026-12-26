const express=require("express");

const http=require("http");

const {Server}=require("socket.io");

const socketHandler=require("./socket");

const app=express();

const server=http.createServer(app);

const io=new Server(server,{
    cors:{
        origin:"*"
    }
});

app.use(express.static("../public"));

socketHandler(io);

server.listen(3000,()=>{

    console.log("Server Running");

});

const exportRoute=require("./routes/export");

app.use("/export",exportRoute);

const apiRoute = require("./routes/api");

app.use("/api", apiRoute);