const pages=document.querySelectorAll(".slide-page");

let current=0;

let timer=null;

let progressTimer=null;

let playing=true;

let duration=Number(localStorage.getItem("slideDuration"))||30000;

document.getElementById("slideTime").value=duration;

function showPage(index){

    pages.forEach((p,i)=>{

        p.classList.toggle("active",i===index);

    });

}

function nextPage(){

    current++;

    if(current>=pages.length){

        current=0;

    }

    showPage(current);

    startProgress();

}

function prevPage(){

    current--;

    if(current<0){

        current=pages.length-1;

    }

    showPage(current);

    startProgress();

}

function startSlide(){

    stopSlide();

    timer=setInterval(nextPage,duration);

    playing=true;

    startProgress();

}

function stopSlide(){

    clearInterval(timer);

    clearInterval(progressTimer);

    playing=false;

}

function startProgress(){

    clearInterval(progressTimer);

    const bar=document.getElementById("progressBar");

    let width=0;

    bar.style.width="0%";

    const step=100/(duration/100);

    progressTimer=setInterval(()=>{

        width+=step;

        if(width>=100){

            width=100;

        }

        bar.style.width=width+"%";

    },100);

}

showPage(current);

startSlide();