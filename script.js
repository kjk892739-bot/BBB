// ==================================
// BABY B - MAIN JAVASCRIPT
// ==================================

document.addEventListener("DOMContentLoaded", () => {

    console.log("BABY B Website Loaded!");

    // เอฟเฟกต์เมื่อเลื่อนหน้าเว็บ
    const cards = document.querySelectorAll(".card");

    const observer = new IntersectionObserver((entries) => {

        entries.forEach(entry => {

            if (entry.isIntersecting) {
                entry.target.classList.add("show");
            }

        });

    }, {
        threshold: 0.15
    });

    cards.forEach(card => {
        observer.observe(card);
    });


    // เอฟเฟกต์คลิกปุ่ม
    const buttons = document.querySelectorAll(
        ".main-button, .nav-button"
    );

    buttons.forEach(button => {

        button.addEventListener("click", () => {

            console.log("BABY B Button Clicked");

        });

    });


    // แสดงปีปัจจุบันใน Footer
    const footer = document.querySelector("footer");

    if (footer) {

        footer.innerHTML = `
            <p>© ${new Date().getFullYear()} BABY B. ALL RIGHTS RESERVED.</p>
        `;

    }

});


// ==================================
// SERVER STATUS
// ==================================

const serverStatus = {

    online: true,

    getStatus() {

        return this.online ? "ONLINE" : "OFFLINE";

    }

};


// ==================================
// ACTIVITY COUNTDOWN
// ==================================

function activityCountdown(targetDate) {

    const now = new Date().getTime();

    const target = new Date(targetDate).getTime();

    const distance = target - now;

    if (distance <= 0) {
        return "กิจกรรมเริ่มแล้ว";
    }

    const days = Math.floor(
        distance / (1000 * 60 * 60 * 24)
    );

    const hours = Math.floor(
        (distance % (1000 * 60 * 60 * 24)) /
        (1000 * 60 * 60)
    );

    const minutes = Math.floor(
        (distance % (1000 * 60 * 60)) /
        (1000 * 60)
    );

    return `${days} วัน ${hours} ชั่วโมง ${minutes} นาที`;

}


// ==================================
// BABY B CONFIG
// ==================================

const BABY_B = {

    name: "BABY B",

    theme: "black-pink",

    version: "1.0.0"

};

console.log("Welcome to " + BABY_B.name);
