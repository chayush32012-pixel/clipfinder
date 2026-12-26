# Om Sai Food Grains

Online ordering page. Customers fill a cart and send the order on WhatsApp. Plain HTML, CSS and JavaScript, with no build step: open `index.html`, or upload this folder to any web host.

## Change products, prices and stock

Everything is in `products.js`:

- **Price:** the number for each pack size, in rupees. Use `null` for "Price on request".
- **Out of stock:** add `inStock: false` to the product.
- **Sample prices:** set `samplePrices: false` once real prices are in, to hide the notice above the products.
- **Phones, WhatsApp number, address:** in `STORE` at the top.
- **Search:** add other spellings to a product's `search` text.
- **Photos:** `images/<product id>.jpg`, 600 x 450. A product without one shows a line drawing.

If you replace a photo, update `credits.html`. Most of the current photos need their credit kept.
