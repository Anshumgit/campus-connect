const currentPage =
window.location.pathname.split("/").pop();

document.querySelectorAll(".nav-item")
.forEach(item => {

    const page = item.dataset.page;

    if (
        currentPage.includes(page)
    ) {
        item.classList.add("active");
    }
});