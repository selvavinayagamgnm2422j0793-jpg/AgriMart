export const INDIA_STATES_DISTRICTS: Record<string, string[]> = {
  'Andhra Pradesh': ['Anantapur', 'Chittoor', 'East Godavari', 'Guntur', 'Krishna', 'Kurnool', 'Nellore', 'Prakasam', 'Visakhapatnam', 'West Godavari'],
  'Assam': ['Barpeta', 'Cachar', 'Dibrugarh', 'Guwahati (Kamrup Metro)', 'Jorhat', 'Nagaon', 'Sivasagar', 'Tezpur (Sonitpur)'],
  'Bihar': ['Bhagalpur', 'Darbhanga', 'Gaya', 'Muzaffarpur', 'Nalanda', 'Patna', 'Purnia', 'Samastipur'],
  'Chhattisgarh': ['Bilaspur', 'Durg', 'Korba', 'Raigarh', 'Raipur', 'Rajnandgaon'],
  'Gujarat': ['Ahmedabad', 'Amreli', 'Anand', 'Banaskantha', 'Bhavnagar', 'Junagadh', 'Kutch', 'Mehsana', 'Rajkot', 'Surat', 'Vadodara'],
  'Haryana': ['Ambala', 'Faridabad', 'Gurugram', 'Hisar', 'Karnal', 'Kurukshetra', 'Panipat', 'Rohtak', 'Sirsa'],
  'Himachal Pradesh': ['Kangra', 'Kullu', 'Mandi', 'Shimla', 'Solan', 'Una'],
  'Jharkhand': ['Bokaro', 'Dhanbad', 'East Singhbhum', 'Hazaribagh', 'Ranchi'],
  'Karnataka': ['Bagalkot', 'Belagavi', 'Bengaluru Rural', 'Bengaluru Urban', 'Chikkamagaluru', 'Dharwad', 'Hassan', 'Kodagu', 'Mandya', 'Mysuru', 'Shivamogga', 'Tumakuru'],
  'Kerala': ['Alappuzha', 'Ernakulam', 'Idukki', 'Kannur', 'Kollam', 'Kottayam', 'Kozhikode', 'Malappuram', 'Palakkad', 'Thiruvananthapuram', 'Thrissur', 'Wayanad'],
  'Madhya Pradesh': ['Bhopal', 'Gwalior', 'Indore', 'Jabalpur', 'Ratlam', 'Sagar', 'Sehore', 'Ujjain', 'Vidisha'],
  'Maharashtra': ['Ahmednagar', 'Amravati', 'Aurangabad (Chh. Sambhajinagar)', 'Kolhapur', 'Mumbai Suburban', 'Nagpur', 'Nashik', 'Pune', 'Ratnagiri', 'Sangli', 'Satara', 'Solapur'],
  'Odisha': ['Balasore', 'Cuttack', 'Ganjam', 'Khordha', 'Koraput', 'Puri', 'Sambalpur'],
  'Punjab': ['Amritsar', 'Bathinda', 'Ferozepur', 'Hoshiarpur', 'Jalandhar', 'Ludhiana', 'Patiala', 'Sangrur'],
  'Rajasthan': ['Ajmer', 'Alwar', 'Bikaner', 'Jaipur', 'Jodhpur', 'Kota', 'Nagaur', 'Sikar', 'Sri Ganganagar', 'Udaipur'],
  'Tamil Nadu': ['Coimbatore', 'Cuddalore', 'Dindigul', 'Erode', 'Kanchipuram', 'Kanyakumari', 'Madurai', 'Nagapattinam', 'Nilgiris', 'Salem', 'Thanjavur', 'Tiruchirappalli', 'Tirunelveli', 'Tiruppur', 'Vellore', 'Villupuram'],
  'Telangana': ['Adilabad', 'Hyderabad', 'Karimnagar', 'Khammam', 'Nalgonda', 'Nizamabad', 'Rangareddy', 'Warangal'],
  'Uttar Pradesh': ['Agra', 'Aligarh', 'Ayodhya', 'Bareilly', 'Gorakhpur', 'Kanpur Nagar', 'Lucknow', 'Meerut', 'Moradabad', 'Prayagraj', 'Saharanpur', 'Varanasi'],
  'Uttarakhand': ['Almora', 'Dehradun', 'Haridwar', 'Nainital', 'Pauri Garhwal', 'Udham Singh Nagar'],
  'West Bengal': ['Bankura', 'Bardhaman', 'Darjeeling', 'Hooghly', 'Howrah', 'Jalpaiguri', 'Kolkata', 'Murshidabad', 'Nadia', 'North 24 Parganas'],
  'Delhi NCR': ['Central Delhi', 'East Delhi', 'New Delhi', 'North Delhi', 'South Delhi', 'West Delhi'],
};

export const INDIAN_STATES = Object.keys(INDIA_STATES_DISTRICTS).sort();

export function getDistrictsForState(state: string): string[] {
  return INDIA_STATES_DISTRICTS[state] || [];
}

export const FARM_TYPES = [
  'Certified Organic Farm',
  'Natural / Zero-Budget Farm',
  'Smallholder Family Farm',
  'Farmer Producer Organisation (FPO)',
  'Orchard & Horticulture Estate',
  'Dairy & Poultry Farm',
  'Spice & Plantation Estate',
  'Grain & Millet Cooperative',
];

export const PRODUCT_UNITS = [
  'kg',
  '500 g',
  '250 g',
  'litre',
  '500 ml',
  'dozen',
  'piece',
  'bunch',
  'bag (5 kg)',
  'bag (10 kg)',
  'bag (25 kg)',
  'box',
];
