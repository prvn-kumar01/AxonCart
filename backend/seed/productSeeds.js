const Product = require('../models/product');
const dotenv = require('dotenv');
const path = require('path');
const mongoose = require('mongoose');
const { deriveDeviceIntelligence, inferDeviceRole } = require('../utils/catalogSpecs');

// Sample product data -- to be replaced with actual products
// ONLY RUN ONCE! DO NOT RUN AFTER RUNNING WEAVIATE SYNC
const productSeeds = [
  {
    name: 'iPhone 15 Pro Max',
    description: "Apple's latest flagship smartphone.",
    price: 1099,
    category: 'electronics',
    image: 'https://cdn.tgdd.vn/Products/Images/42/305658/iphone-15-pro-max-blue-thumbnew-600x600.jpg',
    brand: 'Apple',
    stock: 100,
  },
  {
    name: 'MacBook Air M2',
    description: 'Powerful and lightweight laptop from Apple.',
    price: 1199,
    category: 'computers',
    image: 'https://cdn8.web4s.vn/media/products/mac-air-m2/macbookairm2-midnight%201.jpg',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'MacBook Pro 14" M2 Pro',
    description: 'High-performance laptop with M2 Pro chip.',
    price: 1999,
    category: 'computers',
    image:
      'https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/refurb-mbp14-m2-silver-202303?wid=1144&hei=1144&fmt=jpeg&qlt=90&.v=ZmdRZFZQaThmdmpsRzMrNlU0TnIrNVN1UEFsa2dENVBwbUVOOUlVZ3dMdmRxTENLaEJiU0o5a1FqaDFsUHhYNjE1UUxLT2t0cW42N3FvQzVqaGhrVVltRElNTjY0QXJtekNDMXFQT2xOSU4rYWpGdS9XeFgvbS9ITnNYOEhYaG4',
    brand: 'Apple',
    stock: 30,
  },
  {
    name: 'Sony WH-1000XM5 Headphones',
    description: 'Industry-leading noise-canceling headphones.',
    price: 399,
    category: 'electronics',
    image: 'https://bizweb.dktcdn.net/100/340/129/products/wh1000xm5-midnightblue-2-cuongphanvn.jpg?v=1714306049613',
    brand: 'Sony',
    stock: 200,
  },
  {
    name: 'Samsung 65" QLED TV',
    description: 'Immersive 4K TV experience with QLED technology.',
    price: 1499,
    category: 'electronics',
    image: 'https://cdn.mediamart.vn/images/product/qled-tivi-4k-samsung-65-inch-65q80c-smart-tv_5304e716.png', // Replace with actual image URL
    brand: 'Samsung',
    stock: 10,
  },
  {
    name: 'Canon EOS R5',
    description: 'High-performance mirrorless camera from Canon.',
    price: 3799,
    category: 'electronics',
    image: 'https://i1.adis.ws/i/canon/eos-r5_front_rf24-105mmf4lisusm_square_32c26ad194234d42b3cd9e582a21c99b',
    brand: 'Canon',
    stock: 5,
  },
  {
    name: 'Apple Watch Series 7',
    description: 'Stay connected and healthy with the latest Apple Watch.',
    price: 399,
    category: 'electronics',
    image:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8d/Apple_Watch_Series_7%3B_January_2022_%2801%29.jpg/960px-Apple_Watch_Series_7%3B_January_2022_%2801%29.jpg',
    brand: 'Apple',
    stock: 100,
  },
  {
    name: 'Dell XPS 15',
    description: 'Powerful laptop with stunning 4K display.',
    price: 1799,
    category: 'computers',
    image: 'https://i.dell.com/assetlink/img/global/laptop-xps-dx16263-gy-gallery-1-dl12v3lo-large.png?wid=800',
    brand: 'Dell',
    stock: 20,
  },
  {
    name: 'Samsung Galaxy Tab S7+',
    description: 'Premium Android tablet with stunning AMOLED display.',
    price: 849,
    category: 'electronics',
    image: 'https://hanoicomputercdn.com/media/product/60370_may_tinh_bang_samsung_galaxy_tab_s7_plus_128gb_den.png',
    brand: 'Samsung',
    stock: 30,
  },
  {
    name: 'Sony A7 IV',
    description: 'Full-frame mirrorless camera with 33MP sensor.',
    price: 2499,
    category: 'electronics',
    image: 'https://zshop.vn/images/detailed/92/1634812545_1667800.jpg',
    brand: 'Sony',
    stock: 10,
  },
  {
    name: 'LG C1 OLED TV',
    description: 'Stunning OLED TV with great picture quality.',
    price: 1999,
    category: 'electronics',
    image: 'https://product.hstatic.net/200000574527/product/dz-6_ac9672a6534245fcbb1a4938a1337907_1024x1024.jpg',
    brand: 'LG',
    stock: 15,
  },
  {
    name: 'Microsoft Surface Laptop 4',
    description: 'Sleek and powerful laptop from Microsoft.',
    price: 1299,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/617for1TmjL.jpg',
    brand: 'Microsoft',
    stock: 25,
  },
  {
    name: 'GoPro Hero 10 Black',
    description: 'High-performance action camera for capturing your adventures.',
    price: 499,
    category: 'electronics',
    image: 'https://cdn.vjshop.vn/camera-hanh-dong/gopro/gopro-hero-10/gopro-hero-10-1000x1000.png',
    brand: 'GoPro',
    stock: 50,
  },
  {
    name: 'Bose QuietComfort 45 Headphones',
    description: 'Premium noise-canceling headphones for immersive audio experience.',
    price: 329,
    category: 'electronics',
    image: 'https://cdn.nguyenkimmall.com/images/detailed/848/10054167-tai-nghe-khong-day-bose-quietcomfort-45-den-866724-0100-1.jpg',
    brand: 'Bose',
    stock: 100,
  },
  {
    name: 'iPad Pro 12.9" (2022)',
    description: 'Powerful tablet with M1 chip and stunning Liquid Retina XDR display.',
    price: 1099,
    category: 'electronics',
    image: 'https://cdn2.cellphones.com.vn/x/media/catalog/product/i/p/ipad-pro-13-select-202210_3_3_1_1.png',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'Samsung Galaxy S22 Ultra',
    description: "Samsung's latest flagship smartphone with S Pen support.",
    price: 1199,
    category: 'electronics',
    image:
      'https://i5.walmartimages.com/seo/Samsung-Galaxy-S22-Ultra-5G-SM-S908U1-256GB-Green-US-Model-Factory-Unlocked-Cell-Phone-Very-Good-Condition_0b4b7166-2688-4e0c-954d-539d5ea29ad9.5946110fe2a2c21cda0b256e2969a555.jpeg',
    brand: 'Samsung',
    stock: 30,
  },
  {
    name: 'Sony A7C',
    description: 'Compact full-frame mirrorless camera with 24MP sensor.',
    price: 1799,
    category: 'electronics',
    image: 'https://cdn.vjshop.vn/may-anh/mirrorless/sony/sony-alpha-a7c/sony-a7c-black-1.jpg',
    brand: 'Sony',
    stock: 10,
  },
  {
    name: 'LG Gram 17" Laptop',
    description: 'Ultra-lightweight laptop with long battery life.',
    price: 1499,
    category: 'computers',
    image: 'https://lapvip.vn/upload/products/original/lg-gram-17-20232-1700187329.jpg',
    brand: 'LG',
    stock: 20,
  },
  {
    name: 'Canon EOS R6',
    description: 'High-performance mirrorless camera with 20MP sensor.',
    price: 2499,
    category: 'electronics',
    image: 'https://cdn.vjshop.vn/may-anh/mirrorless/canon/canon-eos-r6/canon-eos-r6-1-1500x1500.jpg',
    brand: 'Canon',
    stock: 5,
  },
  {
    name: 'Apple AirPods Max',
    description: 'Premium over-ear headphones with high-fidelity audio.',
    price: 549,
    category: 'electronics',
    image:
      'https://store.storeimages.cdn-apple.com/8756/as-images.apple.com/is/airpods-max-hero-select-202011_FMT_WHH?wid=607&hei=556&fmt=jpeg&qlt=90&.v=1633623988000',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'Dell XPS 13',
    description: 'Ultra-portable laptop with stunning InfinityEdge display.',
    price: 999,
    category: 'computers',
    image: 'https://product.hstatic.net/1000331874/product/dell_xps_13_dc9a366cc90c495b9a3da844f2a08cb9_1024x1024.jpg',
    brand: 'Dell',
    stock: 30,
  },
  {
    name: 'Samsung Galaxy Watch 4',
    description: 'Stylish smartwatch with advanced health tracking features.',
    price: 249,
    category: 'electronics',
    image: 'https://cdn-v2.didongviet.vn/files/media/catalog/product/s/a/samsung-galaxy-watch-4-40mm-likenew-mau-den-didongviet.jpeg',
    brand: 'Samsung',
    stock: 100,
  },
  {
    name: 'Sony WH-1000XM4 Headphones',
    description: 'Premium noise-canceling headphones with long battery life.',
    price: 349,
    category: 'electronics',
    image: 'https://www.sony.com.vn/image/5d02da5df552836db894cead8a68f5f3?fmt=pjpeg&wid=330&bgcolor=FFFFFF&bgc=FFFFFF',
    brand: 'Sony',
    stock: 100,
  },
  {
    name: 'Microsoft Surface Pro 8',
    description: 'Versatile 2-in-1 laptop with high-resolution touchscreen.',
    price: 1099,
    category: 'computers',
    image:
      'https://i5.walmartimages.com/seo/Microsoft-Surface-Pro-8-13-2880x1920-i5-1135G7-8-256GB-SSD-GRAPHITE_2420c241-6f5d-414e-8ea7-9fd21f5c738e.a52cad9a8bb4e28eea851090f3df36c3.jpeg?odnHeight=768&odnWidth=768&odnBg=FFFFFF',
    brand: 'Microsoft',
    stock: 25,
  },
  {
    name: 'GoPro Hero 9 Black',
    description: 'Action camera with advanced stabilization and 5K video.',
    price: 399,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/513QgYmBUrL._UF894,1000_QL80_.jpg',
    brand: 'GoPro',
    stock: 50,
  },
  {
    name: 'Bose Noise Cancelling Headphones 700',
    description: 'Premium headphones with adaptive noise cancellation.',
    price: 379,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/51ovuAC+fML._UF894,1000_QL80_.jpg',
    brand: 'Bose',
    stock: 100,
  },
  {
    name: 'iPad Air (2022)',
    description: 'Powerful tablet with M1 chip and Liquid Retina display.',
    price: 599,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/61j3ZmlDciL.jpg',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'Samsung Galaxy Z Fold3',
    description: 'Innovative foldable smartphone with S Pen support.',
    price: 1799,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/71MFE2UY6-L._UF894,1000_QL80_.jpg',
    brand: 'Samsung',
    stock: 30,
  },
  {
    name: 'Sony A6600',
    description: 'Compact mirrorless camera with 24MP sensor and fast autofocus.',
    price: 1399,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/71S46KIWZSL._UF894,1000_QL80_.jpg',
    brand: 'Sony',
    stock: 10,
  },
  {
    name: 'LG OLED C1 Series TV',
    description: 'Stunning OLED TV with Dolby Vision and Dolby Atmos support.',
    price: 1999,
    category: 'electronics',
    image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQOCLMqp7pz0tLjKm2tCeJOeJ2EJ5Y5kkmf2w&s',
    brand: 'LG',
    stock: 15,
  },
  {
    name: 'Dell Inspiron 15 Laptop',
    description: 'Affordable laptop with great performance for everyday tasks.',
    price: 699,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/51OQ4248r-L._UF894,1000_QL80_.jpg',
    brand: 'Dell',
    stock: 20,
  },
  {
    name: 'Apple Mac Mini (M1, 2020)',
    description: 'Compact desktop computer with M1 chip for powerful performance.',
    price: 699,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71pcTYT+ICL._UF894,1000_QL80_.jpg',
    brand: 'Apple',
    stock: 25,
  },
  {
    name: 'Samsung Galaxy Buds Pro',
    description: 'Premium true wireless earbuds with active noise cancellation.',
    price: 199,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/51c8jaXEp+S.jpg',
    brand: 'Samsung',
    stock: 100,
  },
  {
    name: 'Sony WH-CH710N Headphones',
    description: 'Affordable noise-canceling headphones with long battery life.',
    price: 199,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/51VQwL2+wuL._UF894,1000_QL80_.jpg',
    brand: 'Sony',
    stock: 100,
  },
  {
    name: 'Microsoft Surface Laptop Go',
    description: 'Compact and affordable laptop with great performance.',
    price: 699,
    category: 'computers',
    image: 'https://cdn-dynmedia-1.microsoft.com/is/image/microsoftcorp/FL2C-A-BB-00?qlt=90&wid=1253&hei=705&extendN=0.12,0.12,0.12,0.12&bgc=FFFFFFFF&fmt=jpg',
    brand: 'Microsoft',
    stock: 25,
  },
  {
    name: 'GoPro Hero 8 Black',
    description: 'Action camera with HyperSmooth stabilization and 4K video.',
    price: 299,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/61oRRIabmZL.jpg',
    brand: 'GoPro',
    stock: 50,
  },
  {
    name: 'Bose SoundLink Revolve+ Bluetooth Speaker',
    description: 'Portable Bluetooth speaker with 360-degree sound.',
    price: 299,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/61mkO-GAIaL.jpg',
    brand: 'Bose',
    stock: 100,
  },
  {
    name: 'iPad Mini (2021)',
    description: 'Compact tablet with A15 Bionic chip and Liquid Retina display.',
    price: 499,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/71wEKxQlZkL.jpg',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'Samsung Galaxy Z Flip3',
    description: 'Innovative foldable smartphone with compact design.',
    price: 999,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/61gELRjp5NL._UF894,1000_QL80_.jpg',
    brand: 'Samsung',
    stock: 30,
  },
  {
    name: 'Sony A7R IV',
    description: 'High-resolution full-frame mirrorless camera with 61MP sensor.',
    price: 3499,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/71qre0hvi6L.jpg',
    brand: 'Sony',
    stock: 10,
  },
  {
    name: 'LG Gram 14" Laptop',
    description: 'Ultra-lightweight laptop with long battery life.',
    price: 1299,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71Y8Jwu4DHL._UF894,1000_QL80_.jpg',
    brand: 'LG',
    stock: 20,
  },
  {
    name: 'Canon EOS M50 Mark II',
    description: 'Compact mirrorless camera with 24MP sensor and Dual Pixel autofocus.',
    price: 699,
    category: 'electronics',
    image:
      'https://cdn.media.amplience.net/i/canon/eos-m50-mark-ii-black-the-front-m15-45_gallery-images_04_06baea4af09f4197afef103303f8ffac?$prod-gallery-1by1-jpg$',
    brand: 'Canon',
    stock: 5,
  },
  {
    name: 'Apple AirPods Pro (2nd Gen)',
    description: 'Premium true wireless earbuds with active noise cancellation.',
    price: 249,
    category: 'electronics',
    image:
      'https://store.storeimages.cdn-apple.com/1/as-images.apple.com/is/airpods-pro-2-hero-select-202409_FMT_WHH?wid=750&hei=556&fmt=jpeg&qlt=90&.v=1724041668836',
    brand: 'Apple',
    stock: 50,
  },
  {
    name: 'Dell XPS 17 Laptop',
    description: 'Powerful laptop with stunning 4K display and dedicated graphics.',
    price: 1999,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/81S-yXzvFPL.jpg',
    brand: 'Dell',
    stock: 30,
  },
  {
    name: 'Samsung Galaxy Watch Active2',
    description: 'Stylish smartwatch with fitness tracking features.',
    price: 249,
    category: 'electronics',
    image: 'https://image-us.samsung.com/SamsungUS/home/mobile/wearables/pdp/sm-r820nzkaxar/Gallery-Active2-BT-44mm-AquaBlack-1.jpg',
    brand: 'Samsung',
    stock: 100,
  },
  {
    name: 'Sony WH-XB900N Headphones',
    description: 'Affordable noise-canceling headphones with extra bass.',
    price: 249,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/I/51VlRUpPWqL._UF894,1000_QL80_.jpg',
    brand: 'Sony',
    stock: 100,
  },
  {
    name: 'Microsoft Surface Pro X',
    description: 'Sleek 2-in-1 laptop with ARM processor and LTE connectivity.',
    price: 999,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71cEgrftILL.jpg',
    brand: 'Microsoft',
    stock: 25,
  },
  {
    name: 'DJI Mavic Air 2',
    description: 'Compact drone with 4K video and intelligent shooting modes.',
    price: 799,
    category: 'electronics',
    image: 'https://se-cdn.djiits.com/tpc/uploads/carousel/image/36686a09675382bfb57d7d12a3a1165f@ultra.jpg',
    brand: 'DJI',
    stock: 50,
  },
  {
    name: 'Bose SoundSport Free Wireless Earbuds',
    description: 'True wireless earbuds with great sound and comfort.',
    price: 199,
    category: 'electronics',
    image: 'https://m.media-amazon.com/images/S/aplus-media/sota/6fb5cb83-8f6c-40e0-b439-7090e75a0bd2._CR0,0,800,600_PT0_SX800__.jpg',
    brand: 'Bose',
    stock: 100,
  },
  {
    name: 'DJI Osmo Pocket 2',
    description: 'Compact handheld gimbal camera with 4K video.',
    price: 349,
    category: 'electronics',
    image: 'https://se-cdn.djiits.com/tpc/uploads/carousel/image/8882692311e107b9f4f490d774ca43eb@ultra.jpg',
    brand: 'DJI',
    stock: 50,
  },
  {
    name: 'Apple MacBook Pro 16" (2021)',
    description: 'Powerful laptop with M1 Pro chip and stunning Liquid Retina XDR display.',
    price: 2499,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/615Ovlhw+XL.jpg',
    brand: 'Apple',
    stock: 25,
  },
  {
    name: 'Dell Alienware m15 R6 Gaming Laptop',
    description: 'High-performance gaming laptop with NVIDIA GeForce RTX 3060.',
    price: 1799,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71J1lHBTo3L._UF894,1000_QL80_.jpg',
    brand: 'Dell',
    stock: 20,
  },
  {
    name: 'PC Gamer Gaming Desktop - MSI Infinite S 10th',
    description: 'Powerful gaming desktop with Intel Core i7 and NVIDIA GeForce RTX 2060.',
    price: 1499,
    category: 'computers',
    image: 'https://asset.msi.com/resize/image/global/product/product_160938367260ccf8835e20a8948a748430edc234e1.png62405b38c58fe0f07fcef2367d8a9ba1/1024.png',
    brand: 'MSI',
    stock: 10,
  },
  {
    name: 'ASUS ROG Strix G15 Gaming Laptop',
    description: 'High-performance gaming laptop with AMD Ryzen 7 and NVIDIA GeForce RTX 3060.',
    price: 1299,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71OyrTkxpGL.jpg',
    brand: 'ASUS',
    stock: 15,
  },
  {
    name: 'HP Omen 30L Gaming Desktop',
    description: 'Powerful gaming desktop with Intel Core i7 and NVIDIA GeForce RTX 3070.',
    price: 1599,
    category: 'computers',
    image:
      'https://i5.walmartimages.com/asr/f7e4789b-6186-4669-be30-b72a9ac680f5.6ccc317d4875b0f65f622a615a80dd64.jpeg?odnHeight=768&odnWidth=768&odnBg=FFFFFF',
    brand: 'HP',
    stock: 10,
  },
  {
    name: 'Lenovo Legion 5 Gaming Laptop',
    description: 'High-performance gaming laptop with AMD Ryzen 7 and NVIDIA GeForce RTX 3060.',
    price: 1199,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/51905A7uIVS.jpg',
    brand: 'Lenovo',
    stock: 20,
  },
  {
    name: 'Acer Predator Helios 300 Gaming Laptop',
    description: 'Powerful gaming laptop with Intel Core i7 and NVIDIA GeForce RTX 3060.',
    price: 1299,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/61rjV21bzfL.jpg',
    brand: 'Acer',
    stock: 15,
  },
  {
    name: 'CyberPowerPC Gamer Xtreme VR Gaming PC',
    description: 'Affordable gaming desktop with Intel Core i5 and NVIDIA GeForce GTX 1660.',
    price: 1899,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/71aGDRGJlJL.jpg',
    brand: 'CyberPowerPC',
    stock: 10,
  },
  {
    name: 'Razer Blade 15 Gaming Laptop',
    description: 'High-performance gaming laptop with Intel Core i7 and NVIDIA GeForce RTX 3060.',
    price: 1799,
    category: 'computers',
    image: 'https://m.media-amazon.com/images/I/61wi86i8CZL._UF894,1000_QL80_.jpg',
    brand: 'Razer',
    stock: 20,
  },
  {
    name: 'Anker 100W 3-Port USB-C GaN II Fast Charger',
    description: 'Compact 100W Power Delivery GaN wall charger powering MacBooks, laptops, tablets, and phones simultaneously.',
    price: 69,
    category: 'accessories',
    image: 'https://cdn.shopify.com/s/files/1/0743/7769/1325/files/A2145111_TD01_V11.png?v=1778667781&width=800',
    brand: 'Anker',
    stock: 60,
    specs: {
      ecosystem: 'Universal USB-C',
      wattage: 100,
      ports: ['2x USB-C PD', '1x USB-A'],
      connectivity: ['USB-C PD 3.0'],
      compatibilityTags: ['usb-c', 'apple-ecosystem', 'windows'],
    },
  },
  {
    name: 'CalDigit TS4 Thunderbolt 4 USB-C Hub Dock',
    description: '18-port desktop Thunderbolt 4 dock with 98W host charging, dual 4K display support, 2.5Gb Ethernet, and SD UHS-II reader.',
    price: 349,
    category: 'accessories',
    image: 'https://www.caldigit.com/wp-content/uploads/2021/12/TS4_Thunderbolt-4-Dock_S2V1_D_1920px_Updated-768x432.jpg',
    brand: 'CalDigit',
    stock: 25,
    specs: {
      ecosystem: 'Apple / Windows USB-C',
      wattage: 98,
      ports: ['Thunderbolt 4', 'HDMI / DisplayPort', '2.5GbE', 'SD UHS-II'],
      connectivity: ['Thunderbolt 4', 'USB-C'],
      compatibilityTags: ['usb-c', 'desk-upgrade', 'creator-rig'],
    },
  },
  {
    name: 'Anker 7-in-1 USB-C Portable Hub Adapter',
    description: 'Slim aluminum travel USB-C hub with 4K HDMI, 100W PD pass-through, dual USB-A 3.0, and SD/microSD slots.',
    price: 39,
    category: 'accessories',
    image: 'https://cdn.shopify.com/s/files/1/0493/9834/9974/files/61thMtrP5rL.png?v=1723458964&width=800',
    brand: 'Anker',
    stock: 80,
    specs: {
      ecosystem: 'Universal USB-C',
      wattage: 100,
      ports: ['4K HDMI', 'USB-C PD', '2x USB-A', 'SD Card'],
      connectivity: ['USB-C'],
      compatibilityTags: ['usb-c', 'travel', 'hdmi'],
    },
  },
  {
    name: 'Dell UltraSharp 27" 4K USB-C Hub Monitor',
    description: '27-inch IPS Black 4K UHD monitor with 90W USB-C single-cable power delivery, ergonomic stand, and built-in Ethernet.',
    price: 549,
    category: 'electronics',
    image:
      'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/peripherals/monitors/u-series/u2723qe/spi/ng/monitor-u2723qe-campaign-hero-504x350-ng.psd?fmt=jpg&wid=504&hei=350',
    brand: 'Dell',
    stock: 18,
    specs: {
      ecosystem: 'Apple / Windows USB-C',
      wattage: 90,
      ports: ['USB-C 90W', 'HDMI 2.0', 'DisplayPort'],
      connectivity: ['USB-C', 'HDMI', 'Ethernet'],
      displaySize: '27" 4K IPS',
      compatibilityTags: ['usb-c', 'hdmi', 'desk-upgrade'],
    },
  },
  {
    name: 'Keychron K2 Pro Wireless Mechanical Keyboard',
    description: 'Compact 75% hot-swappable QMK/VIA mechanical keyboard with Bluetooth 5.1 multi-host switching for Mac and Windows.',
    price: 99,
    category: 'accessories',
    image:
      'https://cdn.shopify.com/s/files/1/0059/0630/1017/products/Keychron-K2-Pro-QMK-VIA-custom-mechanical-keyboard-75-percent-layout-Mac-Windows-Linux-hot-swappable-Keychron-K-Pro-switch-red-ISO-UK-layout.jpg?v=1679283614&width=800',
    brand: 'Keychron',
    stock: 45,
    specs: {
      ecosystem: 'Mac / Windows Dual Layout',
      wattage: 5,
      ports: ['USB-C'],
      connectivity: ['Bluetooth 5.1', 'USB-C Wired'],
      compatibilityTags: ['bluetooth', 'usb-c', 'desk-upgrade'],
    },
  },
  {
    name: 'Logitech MX Master 3S Wireless Ergonomic Mouse',
    description: 'Flagship quiet-click creator mouse with 8000 DPI Darkfield sensor, MagSpeed scroll wheel, and multi-device Bluetooth/USB-C.',
    price: 99,
    category: 'accessories',
    image: 'https://m.media-amazon.com/images/I/61ni3t1ryQL._AC_SL1500_.jpg',
    brand: 'Logitech',
    stock: 55,
    specs: {
      ecosystem: 'Universal Mac / Windows',
      wattage: 5,
      ports: ['USB-C Charging'],
      connectivity: ['Bluetooth', 'Logi Bolt'],
      compatibilityTags: ['bluetooth', 'ergonomic', 'desk-upgrade'],
    },
  },
  {
    name: 'Samsung T7 Shield 2TB Portable NVMe SSD',
    description: 'Rugged IP65 water-resistant external USB 3.2 Gen 2 SSD delivering 1,050 MB/s read/write speeds for 4K video and backups.',
    price: 169,
    category: 'accessories',
    image:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0d/SAMSUNG_PROTABLE_SSD_T7_SHIELD_4TB_FRONT_SIDE.jpg/960px-SAMSUNG_PROTABLE_SSD_T7_SHIELD_4TB_FRONT_SIDE.jpg',
    brand: 'Samsung',
    stock: 40,
    specs: {
      ecosystem: 'Universal USB-C',
      wattage: 5,
      ports: ['USB-C 3.2 Gen 2'],
      connectivity: ['USB-C', 'USB-A'],
      compatibilityTags: ['creator-rig', 'usb-c', 'storage'],
    },
  },
  {
    name: 'Shure MV7 USB-C & XLR Podcast Microphone',
    description: 'Broadcast-grade dynamic vocal microphone with built-in USB-C interface, headphone monitoring, and Voice Isolation Technology.',
    price: 249,
    category: 'accessories',
    image: 'https://products.shureweb.eu/shure_product_db/product_main_images/files/0a5/4f1/be-/setcard/fe71d068e73acc951e1c9a0458a7093c.jpeg',
    brand: 'Shure',
    stock: 22,
    specs: {
      ecosystem: 'Creator Audio',
      wattage: 5,
      ports: ['USB-C', 'XLR', '3.5mm Headphone Monitor'],
      connectivity: ['USB-C', 'XLR'],
      compatibilityTags: ['creator-rig', 'usb-c', 'audio'],
    },
  },
  {
    name: 'Logitech Brio 4K Ultra HD Pro Webcam',
    description: '4K HDR desktop webcam with RightLight 3 auto-exposure, dual noise-canceling mics, and USB-C streaming compatibility.',
    price: 159,
    category: 'accessories',
    image: 'https://resource.logitech.com/w_800,q_auto,f_png/content/dam/logitech/en/products/webcams/brio/gallery/brio-gallery-1.png',
    brand: 'Logitech',
    stock: 30,
    specs: {
      ecosystem: 'Universal USB-C',
      wattage: 5,
      ports: ['USB-C / USB-A'],
      connectivity: ['USB-C'],
      compatibilityTags: ['remote-work', 'creator-rig', 'usb-c'],
    },
  },
  {
    name: 'Rain Design mStand Ergonomic Aluminum Laptop Stand',
    description: 'Solid single-piece anodized aluminum stand elevating laptops by 5.9 inches for posture alignment and passive cooling.',
    price: 49,
    category: 'accessories',
    image: 'https://raindesigninc.com/cdn/shop/files/mstand_silver_main_918a94f9-3c57-4ccf-a124-256be144a08b.jpg?v=1722881328&width=800',
    brand: 'Rain Design',
    stock: 50,
    specs: {
      ecosystem: 'Universal Ergonomic',
      wattage: 0,
      ports: ['Rear Cable Organizer'],
      connectivity: ['Passive Aluminum Stand'],
      compatibilityTags: ['ergonomic', 'desk-upgrade'],
    },
  },
  {
    name: 'Belkin BoostCharge Pro 240W Braided USB-C Cable',
    description: '2-meter double-braided USB-C to USB-C Power Delivery cable certified up to 240W charging and fast data sync.',
    price: 29,
    category: 'accessories',
    image:
      'https://www.belkin.com/dw/image/v2/BGBH_PRD/on/demandware.static/-/Sites-master-product-catalog-blk/default/dw44bc19a9/images/hi-res/8/72d36e13ac8bd374_CAB011bt2MBK-boostcharge-pro-flex-usbc-to-usbc-cable-60w-resized-webgg01-6000x6000-us__lz__en_US.jpg',
    brand: 'Belkin',
    stock: 100,
    specs: { ecosystem: 'Universal USB-C', wattage: 240, ports: ['USB-C to USB-C'], connectivity: ['USB-C PD 3.1'], compatibilityTags: ['usb-c', 'charging'] },
  },
  {
    name: 'Anker Soundcore Work Desk Speakerphone',
    description: 'AI voice-enhancing USB-C and Bluetooth conference speakerphone with 360-degree microphone array and 24h battery.',
    price: 119,
    category: 'accessories',
    image: 'https://cdn.shopify.com/s/files/1/0516/3761/6830/files/A3301.png?v=1772274235&width=800',
    brand: 'Anker',
    stock: 35,
    specs: {
      ecosystem: 'Universal Meeting',
      wattage: 10,
      ports: ['USB-C'],
      connectivity: ['Bluetooth', 'USB-C'],
      compatibilityTags: ['remote-work', 'bluetooth', 'usb-c'],
    },
  },
];

const RETIRED_SEED_IMAGES = [
  'https://akbroshop.com/wp-content/uploads/2022/08/hinh-aw-s7-xanh.jpg',
  'https://astringo-rugged.com/wp-content/uploads/2021/12/XPS-9510a.jpg',
  'https://m.media-amazon.com/images/I/51w2v4w5SXL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61w+9P1s1YL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61W2X8gM0LL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/71fF34v9B6L._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61y+P8c7V6L._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61H6n2k5kBL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/71fS82wJURL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/615eK6L9v8L._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61D0S0M1fVL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61bL4fH6xWL._AC_SL1500_.jpg',
  'https://m.media-amazon.com/images/I/61fY1qE9JNL._AC_SL1500_.jpg',
];

const seedDB = async ({ force = false, skipIfExists = true } = {}) => {
  const existingCount = await Product.estimatedDocumentCount();

  if (!force && skipIfExists && existingCount > 0) {
    const seedImageByName = new Map(productSeeds.map(item => [item.name, item.image]));
    const brokenImageDocs = await Product.find({ image: { $in: RETIRED_SEED_IMAGES } }, 'name image').lean();
    if (brokenImageDocs.length) {
      await Promise.all(
        brokenImageDocs
          .filter(doc => seedImageByName.has(doc.name))
          .map(doc => Product.updateOne({ _id: doc._id }, { $set: { image: seedImageByName.get(doc.name) } }))
      );
      console.log(`Updated ${brokenImageDocs.length} retired seed product images.`);
    }
    const misclassifiedAccessories = await Product.find({ category: 'accessories', deviceRole: { $ne: 'accessory' } }, 'name description category').lean();
    if (misclassifiedAccessories.length) {
      await Promise.all(
        misclassifiedAccessories.map(doc => {
          const expectedRole = inferDeviceRole({ name: doc.name, description: doc.description, category: doc.category });
          return Product.updateOne({ _id: doc._id }, { $set: { deviceRole: expectedRole } });
        })
      );
      console.log(`Corrected deviceRole for ${misclassifiedAccessories.length} accessories.`);
    }
    // Backfill structured specs/role/insights cleanly for any existing records missing them
    const missingSpecs = await Product.find({
      $or: [{ deviceRole: { $exists: false } }, { deviceRole: null }, { 'aiInsights.bestFitFor': { $size: 0 } }],
    }).lean();

    if (missingSpecs.length) {
      await Promise.all(
        missingSpecs.map(doc => {
          const derived = deriveDeviceIntelligence(doc);
          return Product.updateOne(
            { _id: doc._id },
            {
              $set: {
                deviceRole: doc.deviceRole || derived.deviceRole,
                specs: doc.specs?.ecosystem ? doc.specs : derived.specs,
                aiInsights: doc.aiInsights?.bestFitFor?.length ? doc.aiInsights : derived.aiInsights,
              },
            }
          );
        })
      );
      console.log(`Enriched specs/insights for ${missingSpecs.length} existing products.`);
    }

    const existingNames = new Set((await Product.find({}, 'name').lean()).map(p => p.name));
    const missingSeeds = productSeeds
      .filter(item => !existingNames.has(item.name))
      .map(item => {
        const derived = deriveDeviceIntelligence(item);
        return {
          ...item,
          deviceRole: derived.deviceRole,
          specs: derived.specs,
          aiInsights: derived.aiInsights,
        };
      });

    if (missingSeeds.length) {
      await Product.insertMany(missingSeeds, { ordered: false }).catch(() => null);
      console.log(`Synced ${missingSeeds.length} new catalog items cleanly.`);
    }

    console.log(`Products already exist (count=${existingCount}). Skipping full reseed.`);
    return { seeded: false, skipped: true, existingCount, addedCount: missingSeeds.length };
  }

  if (force) {
    await Product.deleteMany({});
  }

  const enrichedSeeds = productSeeds.map(item => {
    const derived = deriveDeviceIntelligence(item);
    return {
      ...item,
      deviceRole: derived.deviceRole,
      specs: derived.specs,
      aiInsights: derived.aiInsights,
    };
  });

  const insertedDocs = await Product.insertMany(enrichedSeeds, { ordered: false });
  console.log(`Products data seeded successfully! Inserted ${insertedDocs.length} records.`);

  return { seeded: true, skipped: false, inserted: insertedDocs.length };
};

// Only runs when the "node productSeeds.js dev" command is executed manually
if (process.argv[2] == 'dev') {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
  mongoose.connect(process.env.MONGO_URI, {}).then(async () => {
    await seedDB({ force: true, skipIfExists: false });
    process.exit();
  });
}

module.exports = seedDB;
